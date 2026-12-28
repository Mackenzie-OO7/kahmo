import type { VaultRecord } from '../keys/vault.ts';
import type { HandleStore } from './copyFile.ts';
import { TAB } from './tab.ts';

/** What is on the device outside the locked boxes: the lock itself, and nothing that names a wallet. */
export interface Disk {
  readVault(): Promise<VaultRecord | null>;
  writeVault(vault: VaultRecord): Promise<void>;
  readTries(): Promise<Tries>;
  writeTries(tries: Tries): Promise<void>;
  /** Themes the user saved, as they came. They are checked again every time they are read. */
  readSkins(): Promise<unknown>;
  writeSkins(skins: readonly SavedFile[]): Promise<void>;
  /** A link to the user's spare copy. It holds the file's name, never what is in it. */
  readonly copy: HandleStore;
  erase(): Promise<void>;
}

export interface SavedFile {
  file: unknown;
  /** It came from the marketplace, not from the user's own files. */
  library: boolean;
}

export interface Tries {
  failures: number;
  /** When the next try is allowed, in milliseconds. */
  until: number;
}

/** Anyone going through the browser's stored data sees this name, so it says nothing. */
const DB = 'app';
/** What it was called before. A wallet found there is moved. */
const OLD_DB = 'kahmo';
const STORE = 'kept';
/** Written together with everything that was moved, so a finished move is never done again. */
const MOVED = 'moved';

/** Opens storage. With `create` off, gives null when there is none, and makes none. */
function openDb(name: string, create: boolean): Promise<IDBDatabase | null> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(name, 1);
    let absent = false;
    request.onupgradeneeded = () => {
      if (create) return void request.result.createObjectStore(STORE);
      absent = true;
      request.transaction!.abort();
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      absent ? resolve(null) : reject(request.error ?? new Error('storage refused'));
    request.onblocked = () => reject(new Error('storage blocked'));
  });
}

const finished = (tx: IDBTransaction): Promise<void> =>
  new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onabort = tx.onerror = () => reject(tx.error ?? new Error('storage failed'));
  });

async function readAll(db: IDBDatabase): Promise<Map<IDBValidKey, unknown>> {
  const tx = db.transaction(STORE, 'readonly');
  const [keys, values] = [tx.objectStore(STORE).getAllKeys(), tx.objectStore(STORE).getAll()];
  await finished(tx);
  return new Map(keys.result.map((key, i) => [key, values.result[i] as unknown]));
}

/** Done when it is gone, or as soon as another tab still has it open. Then it goes later. */
const remove = (name: string): Promise<void> =>
  new Promise((resolve) => {
    const request = indexedDB.deleteDatabase(name);
    request.onsuccess = request.onerror = request.onblocked = () => resolve();
  });

/**
 * Moves a wallet out of the old storage. The old one is only deleted after everything in it
 * was written to the new one and read back the same. Returns the storage to use.
 */
async function moveIn(db: IDBDatabase): Promise<IDBDatabase> {
  const old = await openDb(OLD_DB, false);
  if (!old) return db;
  // A tab that is still open may be writing to the old storage. Then the move waits.
  const free = await navigator.locks.request(TAB, { ifAvailable: true }, async (lock) => {
    if (!lock) return false;
    const [was, now] = [await readAll(old), await readAll(db)];
    if (!now.has(MOVED)) {
      // Two different wallets. Never happens by itself, so nothing is touched.
      if (now.has('vault') && was.has('vault')) return true;
      const tx = db.transaction(STORE, 'readwrite', { durability: 'strict' });
      for (const [key, value] of was) tx.objectStore(STORE).put(value, key);
      tx.objectStore(STORE).put(true, MOVED);
      await finished(tx);
      const after = await readAll(db);
      if (JSON.stringify(after.get('vault')) !== JSON.stringify(was.get('vault')))
        throw new Error('storage not copied');
    }
    old.close();
    await remove(OLD_DB);
    return true;
  });
  if (free) return db;
  db.close();
  return old;
}

export async function openDisk(): Promise<Disk> {
  // One tab at a time, so two can not both be moving things.
  const db = await navigator.locks.request('moving', async () => moveIn((await openDb(DB, true))!));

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
    readSkins: () => run<unknown>('readonly', (store) => store.get('looks')),
    writeSkins: async (skins) =>
      void (await run('readwrite', (store) => store.put(skins, 'looks'))),
    copy: {
      read: () => run<unknown>('readonly', (store) => store.get('copy')),
      write: async (handle) => void (await run('readwrite', (store) => store.put(handle, 'copy'))),
    },
    erase: async () => {
      await run('readwrite', (store) => {
        store.clear();
        // Something left in the old storage must not come back as a wallet later.
        return store.put(true, MOVED);
      });
      if (db.name !== OLD_DB) await remove(OLD_DB);
    },
  };
}
