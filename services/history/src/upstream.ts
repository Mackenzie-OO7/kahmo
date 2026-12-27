/** One public contract event, as Stellar RPC returns it. */
export interface PoolEvent {
  id: string;
  type: string;
  ledger: number;
  ledgerClosedAt: string;
  contractId: string;
  topic: string[];
  value: string;
}

export interface RpcError {
  code: number;
  message: string;
  data?: unknown;
}

export class UpstreamError extends Error {
  constructor(readonly error: RpcError) {
    super(error.message);
    this.name = 'UpstreamError';
  }
}

export type Call = (method: string, params?: unknown) => Promise<unknown>;

export const createCall =
  (url: string): Call =>
  async (method, params) => {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
      signal: AbortSignal.timeout(20_000),
    });
    const body = (await response.json()) as { result?: unknown; error?: RpcError };
    if (body.error) throw new UpstreamError(body.error);
    if (!response.ok || body.result === undefined) throw new Error(`upstream ${response.status}`);
    return body.result;
  };

export function readEvent(raw: unknown): PoolEvent {
  const event = raw as Partial<PoolEvent>;
  const good =
    typeof event.id === 'string' &&
    /^\d{19}-\d{10}$/.test(event.id) &&
    Number.isSafeInteger(event.ledger) &&
    Number(BigInt(event.id.slice(0, 19)) >> 32n) === event.ledger &&
    typeof event.contractId === 'string' &&
    typeof event.ledgerClosedAt === 'string' &&
    Array.isArray(event.topic) &&
    event.topic.every((topic) => typeof topic === 'string') &&
    typeof event.value === 'string';
  if (!good) throw new Error('upstream sent an event that makes no sense');
  const { id, ledger, ledgerClosedAt, contractId, topic, value } = event as PoolEvent;
  return { id, type: 'contract', ledger, ledgerClosedAt, contractId, topic, value };
}

export interface Page {
  events: PoolEvent[];
  cursor: string;
  latestLedger: number;
}

export async function getPage(
  call: Call,
  contractIds: readonly string[],
  from: { ledger: number } | { cursor: string },
  limit: number,
): Promise<Page> {
  const start = 'ledger' in from ? { startLedger: from.ledger } : {};
  const pagination = 'cursor' in from ? { cursor: from.cursor, limit } : { limit };
  const result = (await call('getEvents', {
    ...start,
    filters: [{ type: 'contract', contractIds, topics: [['**']] }],
    pagination,
  })) as { events?: unknown[]; cursor?: unknown; latestLedger?: unknown };
  if (!Array.isArray(result.events) || typeof result.cursor !== 'string')
    throw new Error('upstream sent no page');
  return {
    events: result.events.map(readEvent),
    cursor: result.cursor,
    latestLedger: Number(result.latestLedger),
  };
}
