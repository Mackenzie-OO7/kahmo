import { readdirSync, readFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import { LARGEST_THEME, readSkin } from '../../packages/disguise/src/index.ts';

const RASTER: Record<string, string> = {
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
};

/** Joins one theme's folder into the single file the app downloads, and checks it. */
export function joinTheme(folder: string, id: string): string {
  const files: Record<string, string> = {};
  for (const name of readdirSync(join(folder, id)).sort()) {
    const path = join(folder, id, name);
    const type = RASTER[extname(name)];
    if (extname(name) === '.svg') files[name] = readFileSync(path, 'utf8').trim();
    else if (type) files[name] = `data:${type};base64,${readFileSync(path, 'base64')}`;
  }
  const plan = JSON.parse(readFileSync(join(folder, id, 'theme.json'), 'utf8')) as object;
  const text = JSON.stringify({ ...plan, files });
  if (text.length > LARGEST_THEME) throw new Error(`themes/${id}: too big`);
  const skin = readSkin(JSON.parse(text));
  if (skin.id !== id) throw new Error(`themes/${id}: the id in theme.json has to match the folder`);
  return text;
}

/** Every theme in the repo, as the files the marketplace asks for. A bad one stops the build. */
export function libraryFiles(folder: string): Map<string, string> {
  const ids = readdirSync(folder, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map(({ name }) => name)
    .sort();
  const files = new Map([['index.json', JSON.stringify(ids)]]);
  for (const id of ids) files.set(`${id}.json`, joinTheme(folder, id));
  return files;
}
