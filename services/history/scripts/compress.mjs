/** Writes a smaller .br copy beside every large text and WebAssembly file of the built site. */
import { readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { promisify } from 'node:util';
import { brotliCompress, constants } from 'node:zlib';

const site = process.argv[2] ?? 'apps/wallet/dist';
const kinds = new Set([
  '.js',
  '.css',
  '.html',
  '.svg',
  '.json',
  '.webmanifest',
  '.wasm',
  '.r1cs',
  '.bin',
]);
const compress = promisify(brotliCompress);

const files = (await readdir(site, { recursive: true, withFileTypes: true }))
  .filter((entry) => entry.isFile())
  .map((entry) => join(entry.parentPath, entry.name));
let [before, after] = [0, 0];
await Promise.all(
  files.map(async (file) => {
    if (file.endsWith('.br')) return rm(file);
    if (!kinds.has(extname(file))) return;
    const plain = await readFile(file);
    if (plain.length < 1024) return;
    // The best setting takes minutes on the largest files and saves little there.
    const quality = plain.length > 1_000_000 ? 9 : 11;
    const small = await compress(plain, { params: { [constants.BROTLI_PARAM_QUALITY]: quality } });
    if (small.length > plain.length * 0.95) return;
    await writeFile(`${file}.br`, small);
    before += plain.length;
    after += small.length;
  }),
);
process.stdout.write(
  `compressed ${(before / 1e6).toFixed(1)} MB to ${(after / 1e6).toFixed(1)} MB\n`,
);
