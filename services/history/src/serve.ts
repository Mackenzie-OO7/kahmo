import { createServer, type IncomingMessage } from 'node:http';
import { resolve } from 'node:path';
import deployment from '../../../apps/wallet/src/pocket/deployment.json' with { type: 'json' };
import { answer } from './answer.ts';
import { Archive } from './archive.ts';
import { collect } from './collect.ts';
import { sendFile } from './files.ts';
import { HEADERS } from './headers.ts';
import { Limiter, visitorOf } from './limit.ts';
import { createCall } from './upstream.ts';

const PORT = Number(process.env['PORT'] ?? 4173);
const HOST = process.env['HOST'] ?? '127.0.0.1';
const SITE = resolve(process.env['SITE'] ?? 'apps/wallet/dist');
const DATA = resolve(process.env['DATA'] ?? 'data/history');
const RPC = process.env['RPC_URL'] ?? 'https://soroban-testnet.stellar.org';
const OLDER = process.env['OLDER_URL'] ?? 'https://bootnode.dev-nethermind.xyz';
const PROXY = process.env['BEHIND_PROXY'] === '1';
const EVERY = 30_000;
const LARGEST = 16_384;

const pools = deployment.pools.filter((pool) => pool.enabled);
const contracts = [
  ...pools.map((pool) => pool.poolContractId),
  deployment.public_key_registry,
  deployment.asp_membership,
];
const start = Math.min(...pools.map((pool) => pool.deploymentLedger));
const say = (text: string) => process.stdout.write(`${new Date().toISOString()} ${text}\n`);

const archive = await Archive.open(start, DATA);
const follows = new Set(contracts);
let ready = false;

async function keepUp(): Promise<void> {
  try {
    await collect(archive, contracts, createCall(RPC), OLDER ? createCall(OLDER) : null);
    if (!ready) say(`ready: ${archive.events.length} events up to ledger ${archive.tip - 1}`);
    ready = true;
  } catch (error) {
    say(`history: ${error instanceof Error ? error.message : 'failed'}. Trying again.`);
  }
  setTimeout(() => void keepUp(), ready ? EVERY : 5000);
}

async function readBody(request: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size > LARGEST) return null;
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    return null;
  }
}

const questions = new Limiter(120, 20);
const server = createServer((request, response) => {
  for (const [name, value] of Object.entries(HEADERS)) response.setHeader(name, value);
  const path = (request.url ?? '/').split('?')[0]!;
  const handle = async () => {
    if (path === '/history') {
      if (request.method !== 'POST') return void response.writeHead(405, { allow: 'POST' }).end();
      const { remoteAddress } = request.socket;
      const visitor = visitorOf(remoteAddress, request.headers['x-forwarded-for'], PROXY);
      if (!questions.allow(visitor, Date.now()))
        return void response.writeHead(429, { 'retry-after': '5' }).end();
      const text = JSON.stringify(answer(await readBody(request), archive, follows, ready));
      response.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
      return void response.end(text);
    }
    if (path === '/health') {
      response.writeHead(ready ? 200 : 503, { 'content-type': 'application/json' });
      return void response.end(JSON.stringify({ ready, ledger: archive.tip - 1 }));
    }
    if (request.method !== 'GET' && request.method !== 'HEAD')
      return void response.writeHead(405, { allow: 'GET, HEAD' }).end();
    await sendFile(SITE, path, request, response);
  };
  handle().catch(() => {
    if (!response.headersSent) response.writeHead(500);
    response.end();
  });
});
server.requestTimeout = 20_000;
server.headersTimeout = 10_000;
server.on('error', (error: NodeJS.ErrnoException) => {
  if (error.code !== 'EADDRINUSE') throw error;
  say(`port ${PORT} is already in use. Set PORT to another number, then start again.`);
  process.exit(1);
});
server.listen(PORT, HOST, () => say(`open http://localhost:${PORT}`));
void keepUp();
