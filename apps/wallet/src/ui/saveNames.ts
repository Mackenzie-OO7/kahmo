import type { Wallet } from '../state/wallet.ts';

function download(name: string, text: string): Promise<boolean> {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return Promise.resolve(true);
}

/**
 * Puts a locked file with every name where the user wants it. Where the browser can, the
 * wallet keeps that file up to date from then on. Null when the user changed their mind.
 */
export async function saveNames(wallet: Wallet): Promise<'kept' | 'downloaded' | null> {
  const name = `notebook-${new Date().toISOString().slice(0, 10)}.json`;
  const { copy } = wallet.tools;
  if (!copy.works)
    return (await wallet.saveCopy((text) => download(name, text))) ? 'downloaded' : null;
  if (!(await copy.choose(name))) return null;
  if (!(await wallet.saveCopy((text) => copy.write(text)))) throw new Error('copy not written');
  return 'kept';
}
