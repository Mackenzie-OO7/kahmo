/** The user's own file that the wallet keeps up to date by itself. */
export interface CopyFile {
  /** Whether this browser can do it at all. Firefox and Safari can't. */
  readonly works: boolean;
  /** Asks where the file should be. False when the user closes the question. */
  choose(name: string): Promise<boolean>;
  /** False when there is no file, or the browser no longer allows writing to it. */
  write(text: string): Promise<boolean>;
}

/** Not in TypeScript's own list yet. */
interface Handle extends FileSystemFileHandle {
  queryPermission(options: { mode: 'readwrite' }): Promise<PermissionState>;
  requestPermission(options: { mode: 'readwrite' }): Promise<PermissionState>;
}
interface Picker {
  showSaveFilePicker?: (options: {
    suggestedName: string;
    types: { accept: Record<string, string[]> }[];
  }) => Promise<Handle>;
}

/** Where the link to the file is kept between visits. */
export interface HandleStore {
  read(): Promise<unknown>;
  write(handle: unknown): Promise<void>;
}

export function browserCopyFile(store: HandleStore, page: Picker = window as Picker): CopyFile {
  const ask = page.showSaveFilePicker;
  let refused = false;

  /** After a restart Chrome wants to hear yes again. It is asked once, and only after a tap. */
  async function allowed(handle: Handle): Promise<boolean> {
    const mode = { mode: 'readwrite' } as const;
    if ((await handle.queryPermission(mode)) === 'granted') return true;
    if (refused || !navigator.userActivation?.isActive) return false;
    refused = (await handle.requestPermission(mode)) !== 'granted';
    return !refused;
  }

  return {
    works: Boolean(ask),
    async choose(name) {
      if (!ask) return false;
      try {
        const handle = await ask.call(page, {
          suggestedName: name,
          types: [{ accept: { 'application/json': ['.json'] } }],
        });
        await store.write(handle);
        refused = false;
        return true;
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') return false;
        throw error;
      }
    },
    async write(text) {
      const handle = (await store.read()) as Handle | null;
      if (!handle) return false;
      try {
        if (!(await allowed(handle))) return false;
        // The old file stays whole until close() has finished.
        const file = await handle.createWritable();
        await file.write(text);
        await file.close();
        return true;
      } catch {
        // Moved, deleted, or on a drive that is not there.
        return false;
      }
    },
  };
}
