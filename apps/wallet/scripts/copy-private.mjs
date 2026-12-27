/**
 * Copies the parts of the private payment library this app uses into the site folder.
 * The whole package is 286 MB, most of it for pools and proofs Kahmo does not use.
 */
import { cp, mkdir, readFile, rm } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const app = join(dirname(fileURLToPath(import.meta.url)), '..');
const from = join(app, '../../node_modules/stellar-private-payments');
const { version } = JSON.parse(await readFile(join(from, 'package.json'), 'utf8'));
const to = join(app, 'public/spp', version);

const proofs = ['policy_tx_2_2_B', 'keyOwnership'];
const files = [
  'js/index.js',
  'dist/LICENSE.txt',
  'dist/licenses',
  'dist/prover-threads.js',
  'dist/stellar_private_payments_web.js',
  'dist/stellar_private_payments_web_bg.wasm',
  'dist/workers',
  'dist/circuits/NOTICE.txt',
  'dist/circuits/circuits.json',
  ...proofs.flatMap((name) =>
    ['.graph.bin', '.r1cs', '_proving_key.bin'].map((end) => `dist/circuits/${name}${end}`),
  ),
];

await rm(join(app, 'public/spp'), { recursive: true, force: true });
for (const file of files) {
  await mkdir(dirname(join(to, file)), { recursive: true });
  await cp(join(from, file), join(to, file), {
    recursive: true,
    filter: (path) => !path.endsWith('.d.ts'),
  });
}
