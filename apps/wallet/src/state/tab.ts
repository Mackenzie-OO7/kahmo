/** Never stored. Older versions use the same name, so an old tab and a new one see each other. */
export const TAB = 'kahmo-open';

/**
 * Only one tab may use the wallet, because two could overwrite each other's records.
 * Returns false when another tab has it. `lost` runs if another tab takes over later.
 */
export function claimTab(takeOver: boolean, lost: () => void): Promise<boolean> {
  return new Promise((resolve) => {
    navigator.locks
      .request(TAB, takeOver ? { steal: true } : { ifAvailable: true }, (lock) => {
        resolve(lock !== null);
        return lock ? new Promise<void>(() => undefined) : undefined;
      })
      .catch(lost);
  });
}
