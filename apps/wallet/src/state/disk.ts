import type { VaultRecord } from '../keys/vault.ts';
import type { HandleStore } from './copyFile.ts';

/** What is on the device outside the locked boxes: the lock itself, and nothing that names a wallet. */
export interface Disk {
  readVault(): Promise<VaultRecord | null>;
  writeVault(vault: VaultRecord): Promise<void>;
  readTries(): Promise<Tries>;
  writeTries(tries: Tries): Promise<void>;
  /** A link to the user's spare copy. It holds the file's name, never what is in it. */
  readonly copy: HandleStore;
  erase(): Promise<void>;
}

export interface Tries {
  failures: number;
  /** When the next try is allowed, in milliseconds. */
  until: number;
}

const DB = 'kahmo';
const STORE = 'kept';

export async function openDisk(): Promise<Disk> {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DB, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('storage refused'));
    request.onblocked = () => reject(new Error('storage blocked'));
  });

  /** Resolves only after the browser says the change is on disk. */
  const run = <T>(mode: IDBTransactionMode, act: (store: IDBObjectStore) => IDBRequest<T>) =>
    new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE, mode, { durability: 'strict' });
      const request = act(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(request.result);
      tx.onabort = tx.onerror = () => reject(tx.error ?? new Error('storage failed'));
    });

  return {
    readVault: async () =>
      ((await run('readonly', (store) => store.get('vault'))) as VaultRecord | undefined) ?? null,
    writeVault: async (vault) =>
      void (await run('readwrite', (store) => store.put(vault, 'vault'))),
    readTries: async () =>
      ((await run('readonly', (store) => store.get('tries'))) as Tries | undefined) ?? {
        failures: 0,
        until: 0,
      },
    writeTries: async (tries) =>
      void (await run('readwrite', (store) => store.put(tries, 'tries'))),
    copy: {
      read: () => run<unknown>('readonly', (store) => store.get('copy')),
      write: async (handle) => void (await run('readwrite', (store) => store.put(handle, 'copy'))),
    },
    erase: async () => void (await run('readwrite', (store) => store.clear())),
  };
}
