import { mkdtemp, readdir, readFile, readlink, rm, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as fc from 'fast-check';
import { afterEach, describe, expect, it } from 'vitest';
import { answer, RECENT } from '../src/answer.ts';
import { Archive, cursorAt } from '../src/archive.ts';
import { collect } from '../src/collect.ts';
import { createServer } from 'node:http';
import { fileFor, sendFile } from '../src/files.ts';
import { Limiter, visitorOf } from '../src/limit.ts';
import { readEvent, UpstreamError, type Call, type PoolEvent } from '../src/upstream.ts';

const POOL = 'CPOOL';
const OTHER = 'COTHER';
const START = 1000;

const event = (ledger: number, order = 1, contractId = POOL): PoolEvent => ({
  id: `${((BigInt(ledger) << 32n) + BigInt(order) * 4096n).toString().padStart(19, '0')}-0000000000`,
  type: 'contract',
  ledger,
  ledgerClosedAt: '2026-12-01T00:00:00Z',
  contractId,
  topic: ['AAAA'],
  value: 'AAAB',
});
const after = (id: string) => (e: PoolEvent) => e.id > id;

/** Behaves like Stellar RPC, with a chosen oldest and newest ledger. */
const rpc =
  (events: PoolEvent[], oldest: number, latest: number, pageSize = 1000): Call =>
  (method, params) => {
    if (method === 'getHealth') return Promise.resolve({ oldestLedger: oldest });
    const { startLedger, pagination } = params as {
      startLedger?: number;
      pagination: { cursor?: string };
    };
    if (startLedger !== undefined && startLedger < oldest)
      return Promise.reject(new UpstreamError({ code: -32600, message: 'too old' }));
    const rest = pagination.cursor
      ? events.filter(after(pagination.cursor))
      : events.filter((e) => e.ledger >= startLedger!);
    const page = rest.filter((e) => e.ledger <= latest).slice(0, pageSize);
    const cursor = page.length === pageSize ? page.at(-1)!.id : cursorAt(latest + 1);
    return Promise.resolve({ events: page, cursor, latestLedger: latest });
  };

const folders: string[] = [];
const newFolder = async () => {
  const folder = await mkdtemp(join(tmpdir(), 'kahmo-history-'));
  folders.push(folder);
  return folder;
};
afterEach(async () => {
  for (const folder of folders.splice(0)) await rm(folder, { recursive: true });
});

describe('the archive', () => {
  it('comes back the same after a restart', async () => {
    const folder = await newFolder();
    const first = await Archive.open(START, folder);
    await first.add([event(1001), event(1001, 2), event(1005)], 1010);
    const second = await Archive.open(START, folder);
    expect(second.events).toEqual(first.events);
    expect(second.tip).toBe(1010);
  });

  it('drops a half written line after a crash, then carries on', async () => {
    const folder = await newFolder();
    await (await Archive.open(START, folder)).add([event(1001)], 1002);
    const file = join(folder, 'events.jsonl');
    await writeFile(file, `${await readFile(file, 'utf8')}{"id":"00`);
    const again = await Archive.open(START, folder);
    expect(again.events).toHaveLength(1);
    await again.add([event(1003)], 1004);
    expect((await Archive.open(START, folder)).events.map((e) => e.ledger)).toEqual([1001, 1003]);
  });

  it('refuses to start when saved events have gone missing', async () => {
    const folder = await newFolder();
    await (await Archive.open(START, folder)).add([event(1001)], 1002);
    await writeFile(join(folder, 'events.jsonl'), '');
    await expect(Archive.open(START, folder)).rejects.toThrow('shorter');
  });

  it('never goes back, skips repeats and rejects events from the wrong time', async () => {
    const archive = await Archive.open(START, null);
    await archive.add([event(1001)], 1005);
    await archive.add([event(1001), event(1006)], 1007);
    expect(archive.events).toHaveLength(2);
    await expect(archive.add([], 1003)).rejects.toThrow('go back');
    await expect(archive.add([event(1009)], 1008)).rejects.toThrow('past the new tip');
    expect(archive.events).toHaveLength(2);
  });
});

describe('collecting', () => {
  it('joins an old source and the RPC with nothing lost and nothing twice', async () => {
    const all = Array.from({ length: 60 }, (_, i) => event(1000 + i * 100, (i % 3) + 1));
    const older: Call = (_method, params) => {
      const { startLedger } = params as { startLedger?: number };
      // Sends all it has before ledger 5000, then says to go on elsewhere.
      if (startLedger !== undefined && startLedger < 5000)
        return Promise.resolve({
          events: all.filter((e) => e.ledger < 5000),
          cursor: cursorAt(5000),
          latestLedger: 7000,
        });
      return Promise.reject(
        new UpstreamError({ code: -32002, message: 'go on', data: { fromLedger: 5000 } }),
      );
    };
    const archive = await Archive.open(START, null);
    await collect(archive, [POOL], rpc(all, 4000, 7000), older);
    expect(archive.events).toEqual(all);
    expect(archive.tip).toBe(7001);
  });

  it('gets every event however the pages fall', async () => {
    await fc.assert(
      fc.asyncProperty(fc.array(fc.nat(30), { maxLength: 2600, minLength: 900 }), async (gaps) => {
        let [ledger, order] = [START, 0];
        const all = gaps.map((gap) => {
          // Most ledgers hold several events, so pages end in the middle of one.
          if (gap > 24) [ledger, order] = [ledger + gap - 24, 0];
          return event(ledger, ++order);
        });
        const archive = await Archive.open(START, null);
        await collect(archive, [POOL], rpc(all, 0, ledger + 5), null);
        expect(archive.events).toEqual(all);
      }),
      { numRuns: 25 },
    );
  });

  it('will not leave a gap', async () => {
    const archive = await Archive.open(START, null);
    await expect(collect(archive, [POOL], rpc([], 9000, 9999), null)).rejects.toThrow('older');
    const short: Call = () =>
      Promise.reject(new UpstreamError({ code: -32002, message: '', data: { fromLedger: 6000 } }));
    await expect(collect(archive, [POOL], rpc([], 9000, 9999), short)).rejects.toThrow('gap');
  });

  it.each([
    ['an id that does not match its ledger', { ledger: 7 }],
    ['a broken id', { id: '12-3' }],
    ['a value that is not text', { value: 5 }],
    ['topics that are not text', { topic: [1] }],
  ])('rejects %s', (_name, change) => {
    expect(() => readEvent({ ...event(1001), ...change })).toThrow('no sense');
  });
});

describe('answers', () => {
  const ask = (params: unknown, archive: Archive, ready = true) =>
    answer(
      { jsonrpc: '2.0', id: 1, method: 'getEvents', params },
      archive,
      new Set([POOL, OTHER]),
      ready,
    ) as {
      result?: { events: PoolEvent[]; cursor: string };
      error?: { code: number; data?: { fromLedger: number } };
    };
  const filters = [{ type: 'contract', contractIds: [POOL] }];

  it('lets a reader walk all old events, then hands over to the RPC', async () => {
    const archive = await Archive.open(START, null);
    const all = Array.from({ length: 250 }, (_, i) =>
      event(1001 + i * 400, 1, i % 5 ? POOL : OTHER),
    );
    await archive.add(all, 101_000);
    const handover = 101_000 - RECENT;
    const got: PoolEvent[] = [];
    let page = ask({ startLedger: START, filters, pagination: { limit: 7 } }, archive);
    while (page.result) {
      got.push(...page.result.events);
      page = ask({ filters, pagination: { cursor: page.result.cursor, limit: 7 } }, archive);
    }
    expect(got).toEqual(all.filter((e) => e.contractId === POOL && e.ledger < handover));
    expect(page.error).toMatchObject({ code: -32002, data: { fromLedger: handover } });
  });

  it('says so when it is not ready, and when it does not keep a contract', async () => {
    const archive = await Archive.open(START, null);
    expect(ask({ startLedger: START, filters }, archive, false).error?.code).toBe(-32004);
    expect(
      ask({ startLedger: START, filters: [{ contractIds: ['CX'] }] }, archive).error?.code,
    ).toBe(-32602);
    expect(
      ask({ startLedger: START, filters: [{ contractIds: [POOL, 'CX'] }] }, archive).error?.code,
    ).toBe(-32004);
  });

  it('survives any question at all', async () => {
    const archive = await Archive.open(START, null);
    void fc.assert(
      fc.property(fc.anything(), fc.anything(), fc.anything(), (a, b, c) => {
        const follows = new Set([POOL]);
        const params = { startLedger: a, filters: b, pagination: c };
        expect(answer(a, archive, follows, true)).toHaveProperty('jsonrpc', '2.0');
        expect(
          answer({ jsonrpc: '2.0', id: a, method: 'getEvents', params }, archive, follows, true),
        ).toHaveProperty('jsonrpc', '2.0');
        expect(
          answer(
            {
              jsonrpc: '2.0',
              method: 'getEvents',
              params: { startLedger: 1, filters, pagination: { limit: b, cursor: c } },
            },
            archive,
            follows,
            true,
          ),
        ).toHaveProperty('jsonrpc', '2.0');
      }),
      { numRuns: 300 },
    );
  });
});

describe('files', () => {
  it.each([
    '/../secret',
    '/%2e%2e/secret',
    '/..%2fsecret',
    '/a/../../secret',
    '/.env',
    '/assets/.git/config',
    '/a%00.js',
    '/%',
    '/..\\secret',
    '//etc/../../passwd',
  ])('never leaves the folder for %s', (path) => {
    const file = fileFor('/srv/site', path);
    expect(file === null || (file.startsWith('/srv/site/') && !file.includes('..'))).toBe(true);
    if (path.includes('.env') || path.includes('.git')) expect(file).toBeNull();
  });
  it('serves the page and its parts', () => {
    expect(fileFor('/srv/site', '/')).toBe('/srv/site/index.html');
    expect(fileFor('/home/a/.cache/site', '/assets/x.js')).toBe('/home/a/.cache/site/assets/x.js');
  });
});

describe('sending files', () => {
  it('sends the small copy only to browsers that can read it, and never an outdated one', async () => {
    const folder = await newFolder();
    await writeFile(join(folder, 'a.js'), 'plain');
    await writeFile(join(folder, 'a.js.br'), 'small');
    const server = createServer(
      (request, response) => void sendFile(folder, request.url!, request, response),
    );
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address() as { port: number };
    const get = async (encoding: string, path = '/a.js') => {
      const { request } = await import('node:http');
      return new Promise<{ status: number; body: string; encoding: string | undefined }>(
        (resolve) => {
          request(
            { port, host: '127.0.0.1', path, headers: { 'accept-encoding': encoding } },
            (answer) => {
              let body = '';
              answer.on('data', (part: Buffer) => (body += part.toString()));
              answer.on('end', () =>
                resolve({
                  status: answer.statusCode!,
                  body,
                  encoding: answer.headers['content-encoding'],
                }),
              );
            },
          ).end();
        },
      );
    };
    try {
      expect(await get('gzip, br')).toEqual({ status: 200, body: 'small', encoding: 'br' });
      expect(await get('gzip')).toEqual({ status: 200, body: 'plain', encoding: undefined });
      await utimes(join(folder, 'a.js.br'), 1, 1);
      expect(await get('br')).toEqual({ status: 200, body: 'plain', encoding: undefined });
      expect((await get('br', '/missing.js')).status).toBe(404);
      expect((await get('br', '/../a.js.br/../../etc/passwd')).status).toBe(404);
    } finally {
      server.close();
    }
  });

  // Linux lists the files a program has open. Other systems have no simple way to ask.
  it.skipIf(process.platform !== 'linux')('lets go of the file when a visitor leaves', async () => {
    const folder = await newFolder();
    const file = join(folder, 'big.bin');
    await writeFile(file, Buffer.alloc(20_000_000));
    const openCount = async () => {
      const links = (await readdir('/proc/self/fd')).map((fd) =>
        readlink(`/proc/self/fd/${fd}`).catch(() => ''),
      );
      return (await Promise.all(links)).filter((link) => link === file).length;
    };
    const server = createServer(
      (request, response) => void sendFile(folder, request.url!, request, response),
    );
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address() as { port: number };
    try {
      const leave = new AbortController();
      await fetch(`http://127.0.0.1:${port}/big.bin`, { signal: leave.signal });
      expect(await openCount()).toBe(1);
      leave.abort();
      await expect.poll(openCount).toBe(0);
    } finally {
      server.close();
    }
  });
});

describe('the limiter', () => {
  it('allows a burst, then a steady rate, for each visitor on their own', () => {
    const limiter = new Limiter(3, 1, 2);
    expect([1, 2, 3, 4].map(() => limiter.allow('a', 0))).toEqual([true, true, true, false]);
    expect(limiter.allow('b', 0)).toBe(true);
    expect(limiter.allow('a', 1000)).toBe(true);
    expect(limiter.allow('a', 1000)).toBe(false);
  });

  it('only believes the address the proxy added', () => {
    expect(visitorOf('10.0.0.1', '1.1.1.1, 2.2.2.2', false)).toBe('10.0.0.1');
    expect(visitorOf('10.0.0.1', '1.1.1.1, 2.2.2.2', true)).toBe('2.2.2.2');
    expect(visitorOf('10.0.0.1', undefined, true)).toBe('10.0.0.1');
  });
});
