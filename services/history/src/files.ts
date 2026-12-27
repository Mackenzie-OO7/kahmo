import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { extname, join, resolve, sep } from 'node:path';
import { pipeline } from 'node:stream/promises';

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.wasm': 'application/wasm',
  '.woff2': 'font/woff2',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.txt': 'text/plain; charset=utf-8',
};

/** The file a request path means, or null if it points outside the folder. */
export function fileFor(folder: string, path: string): string | null {
  let clean: string;
  try {
    clean = decodeURIComponent(path);
  } catch {
    return null;
  }
  if (clean.includes('\0') || clean.includes('\\')) return null;
  const root = resolve(folder);
  const file = resolve(join(root, clean === '/' ? 'index.html' : clean));
  if (!file.startsWith(root + sep)) return null;
  const inside = file.slice(root.length).split(sep);
  return inside.some((part) => part.startsWith('.')) ? null : file;
}

export async function sendFile(
  folder: string,
  path: string,
  request: IncomingMessage,
  response: ServerResponse,
): Promise<void> {
  const file = fileFor(folder, path);
  const info = file ? await stat(file).catch(() => null) : null;
  if (!file || !info?.isFile()) {
    response.writeHead(404, { 'content-type': 'text/plain' }).end('Not found');
    return;
  }
  const accepts = String(request.headers['accept-encoding'] ?? '');
  // Written at build time. Only used when it was made from this very file, or later.
  const packed = /\bbr\b/.test(accepts) ? await stat(`${file}.br`).catch(() => null) : null;
  const small = packed?.isFile() && packed.mtimeMs >= info.mtimeMs ? packed : null;
  const sent = small ?? info;
  const etag = `"${sent.size.toString(36)}-${sent.mtimeMs.toString(36)}${small ? '-br' : ''}"`;
  // Files in these folders have a version or a fingerprint in their path.
  const lasting = path.startsWith('/assets/') || path.startsWith('/spp/');
  response.setHeader('etag', etag);
  response.setHeader('vary', 'accept-encoding');
  response.setHeader('cache-control', lasting ? 'public, max-age=31536000, immutable' : 'no-cache');
  if (request.headers['if-none-match'] === etag) {
    response.writeHead(304).end();
    return;
  }
  response.writeHead(200, {
    'content-type': TYPES[extname(file)] ?? 'application/octet-stream',
    'content-length': sent.size,
    ...(small ? { 'content-encoding': 'br' } : {}),
  });
  if (request.method === 'HEAD') response.end();
  // Unlike pipe(), this closes the file when the visitor leaves half way.
  else
    await pipeline(createReadStream(small ? `${file}.br` : file), response).catch(() => undefined);
}
