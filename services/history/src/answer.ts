import { cursorAt, ledgerOf, type Archive } from './archive.ts';

/**
 * About twelve hours of ledgers. Newer events come straight from Stellar's RPC, which looks
 * through at most 10,000 ledgers per question, so one or two questions are enough.
 */
export const RECENT = 8_640;
const MOST = 1000;

type Id = string | number | null;

const fail = (id: Id, code: number, message: string, data?: unknown) => ({
  jsonrpc: '2.0',
  id,
  error: { code, message, ...(data === undefined ? {} : { data }) },
});

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Answers one JSON-RPC question. Only two methods exist, and only for the contracts we follow. */
export function answer(
  question: unknown,
  archive: Archive,
  follows: ReadonlySet<string>,
  ready: boolean,
): object {
  if (!isObject(question) || question['jsonrpc'] !== '2.0')
    return fail(null, -32600, 'Invalid request');
  const id: Id =
    typeof question['id'] === 'string' || typeof question['id'] === 'number'
      ? question['id']
      : null;
  const bad = (why: string) => fail(id, -32602, 'Invalid params', why);
  const { method } = question;
  if (method !== 'getLatestLedger' && method !== 'getEvents')
    return fail(id, -32601, 'Method not found');
  if (!ready) return fail(id, -32004, 'Not ready');
  const latestLedger = archive.tip - 1;
  if (method === 'getLatestLedger')
    return {
      jsonrpc: '2.0',
      id,
      result: { id: '0'.repeat(64), protocolVersion: 30, sequence: latestLedger },
    };

  const params = isObject(question['params']) ? question['params'] : {};
  const filters = params['filters'];
  if (!Array.isArray(filters) || filters.length === 0 || filters.length > 5) return bad('filters');
  const wanted = new Set<string>();
  for (const filter of filters as unknown[]) {
    const contracts = isObject(filter) ? filter['contractIds'] : null;
    if (!Array.isArray(contracts) || contracts.length === 0 || contracts.length > 5)
      return bad('contractIds');
    for (const contract of contracts as unknown[]) {
      if (typeof contract !== 'string') return bad('contractIds');
      wanted.add(contract);
    }
  }
  const known = [...wanted].filter((contract) => follows.has(contract));
  if (known.length === 0) return bad('none of these contracts are kept here');
  if (known.length < wanted.size) return fail(id, -32004, 'Not ready');

  const pagination = isObject(params['pagination']) ? params['pagination'] : {};
  const limit = pagination['limit'] ?? 100;
  if (!Number.isInteger(limit) || (limit as number) < 1 || (limit as number) > MOST)
    return bad('limit');
  const cursor = pagination['cursor'];
  if (cursor !== undefined && (typeof cursor !== 'string' || !/^\d{1,19}-\d{1,10}$/.test(cursor)))
    return bad('cursor');
  const start = params['startLedger'];
  if (cursor === undefined && (!Number.isSafeInteger(start) || (start as number) < 1))
    return bad('startLedger');

  const handover = Math.max(archive.start, archive.tip - RECENT);
  const from = cursor === undefined ? { ledger: start as number } : { cursor };
  const fromLedger = 'cursor' in from ? ledgerOf(from.cursor) : from.ledger;
  if (fromLedger >= handover)
    return fail(id, -32002, 'Continue syncing on your RPC endpoint', {
      reason: 'retention_threshold',
      fromLedger: handover,
    });
  const events = archive.page(from, handover, wanted, limit as number);
  const full = events.length === limit;
  return {
    jsonrpc: '2.0',
    id,
    result: {
      events,
      latestLedger,
      latestLedgerCloseTime: '0',
      oldestLedger: archive.start,
      oldestLedgerCloseTime: '0',
      cursor: full ? events.at(-1)!.id : cursorAt(handover),
    },
  };
}
