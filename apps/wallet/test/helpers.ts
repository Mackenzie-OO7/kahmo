import type { VaultRecord } from '../src/keys/vault.ts';
import { Wallet, type Tools } from '../src/state/wallet.ts';
import type { CopyFile } from '../src/state/copyFile.ts';
import type { Disk, SavedFile, Tries } from '../src/state/disk.ts';
import { createHorizon, type Horizon } from '../src/stellar/horizon.ts';

export const POOL = 'CCVQ542UHTVJ7IMRH4A4X5IPPY5FTOHONQLFXBKRAOTSQBIIBW7RR3ZI';
export const PIN = '482915';

export interface MemoryDisk extends Disk {
  vault: VaultRecord | null;
  tries: Tries;
  skins: SavedFile[];
  broken: boolean;
}

/** Copies on every read and write, as a real disk does. */
export function memoryDisk(): MemoryDisk {
  const disk: MemoryDisk = {
    vault: null,
    tries: { failures: 0, until: 0 },
    skins: [],
    broken: false,
    readVault: () => Promise.resolve(structuredClone(disk.vault)),
    writeVault: (vault) => {
      if (disk.broken) return Promise.reject(new Error('disk full'));
      disk.vault = structuredClone(vault);
      return Promise.resolve();
    },
    readTries: () => Promise.resolve({ ...disk.tries }),
    writeTries: (tries) => Promise.resolve(void (disk.tries = { ...tries })),
    readSkins: () => Promise.resolve(structuredClone(disk.skins)),
    writeSkins: (skins) => Promise.resolve(void (disk.skins = structuredClone([...skins]))),
    copy: { read: () => Promise.resolve(null), write: () => Promise.resolve() },
    erase: () =>
      Promise.resolve(
        void ((disk.vault = null), (disk.skins = []), (disk.tries = { failures: 0, until: 0 })),
      ),
  };
  return disk;
}

export async function makeWallet(
  options: { disk?: Disk; copy?: CopyFile; horizon?: Horizon; phrase?: string } = {},
): Promise<Wallet> {
  const tools: Tools = {
    disk: options.disk ?? memoryDisk(),
    copy: options.copy ?? {
      works: false,
      choose: () => Promise.resolve(false),
      write: () => Promise.resolve(false),
    },
    horizon: options.horizon ?? createHorizon(),
    poolId: POOL,
    readTheme: () => 'timber',
    writeTheme: () => undefined,
  };
  const wallet = new Wallet(tools);
  await wallet.start();
  if (options.phrase) await wallet.create(options.phrase, PIN);
  return wallet;
}
