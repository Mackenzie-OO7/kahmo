import type { Wallet } from '../state/wallet.ts';

/** Puts a locked file with every name in the downloads folder. */
export async function saveNames(wallet: Wallet): Promise<void> {
  const url = URL.createObjectURL(
    new Blob([await wallet.copyNames()], { type: 'application/json' }),
  );
  const link = document.createElement('a');
  link.href = url;
  link.download = `notebook-${new Date().toISOString().slice(0, 10)}.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
