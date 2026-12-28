import { BadTheme, dressUp, LARGEST_THEME, readSkin, type Skin, type Theme } from '@kahmo/disguise';
import type { SavedFile } from './disk.ts';

/** A theme on this device, checked and ready to wear. */
export interface Saved extends SavedFile {
  skin: Skin;
  theme: Theme;
}

/** Each one can be over a megabyte, and nobody needs hundreds. */
export const MOST_SKINS = 24;

/** Checks a theme file. Throws `BadTheme` with the reason if it can't be used. */
export function wearable({ file, library }: SavedFile): Saved {
  const skin = readSkin(file);
  return { file, library, skin, theme: dressUp(skin) };
}

/** What was kept on the device. One that no longer passes the checks is left out. */
export function openSkins(kept: unknown): Saved[] {
  if (!Array.isArray(kept)) return [];
  return kept.flatMap((one: SavedFile) => {
    try {
      return [wearable(one)];
    } catch {
      return [];
    }
  });
}

const asAddress = (file: Blob): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error ?? new Error('file not read'));
    reader.readAsDataURL(file);
  });

/** Joins the files a theme's maker picked: theme.json, and the pictures it names. */
export async function joinFiles(picked: readonly File[]): Promise<unknown> {
  if (picked.reduce((sum, { size }) => sum + size, 0) > LARGEST_THEME)
    throw new BadTheme('These files are too big. 1.5 MB is the most for a whole theme.');
  const plans = picked.filter(({ name }) => /\.json$/i.test(name));
  if (plans.length !== 1) throw new BadTheme('Pick one theme.json, together with its pictures.');
  let plan: unknown;
  try {
    plan = JSON.parse(await plans[0]!.text());
  } catch {
    throw new BadTheme('theme.json is not written correctly. Look for a missing comma or quote.');
  }
  if (typeof plan !== 'object' || plan === null) throw new BadTheme('This is not a theme file.');
  const pictures = await Promise.all(
    picked
      .filter((file) => file !== plans[0])
      .map(async (file): Promise<[string, string]> => [
        file.name,
        /\.svg$/i.test(file.name) ? await file.text() : await asAddress(file),
      ]),
  );
  const inside = (plan as { files?: object }).files;
  return { ...plan, files: { ...inside, ...Object.fromEntries(pictures) } };
}
