import { Keypair } from '@stellar/stellar-sdk/base';
import { describe, expect, it } from 'vitest';
import { ONE } from '../src/lib/money.ts';
import {
  createHorizon,
  HIGHEST_FEE,
  readEntry,
  Unreachable,
  type SubmitResult,
} from '../src/stellar/horizon.ts';
import { deliver, follow, settle, type Outgoing } from '../src/stellar/outbox.ts';

const me = Keypair.random().publicKey();
const them = Keypair.random().publicKey();
const POOL = 'CCVQ542UHTVJ7IMRH4A4X5IPPY5FTOHONQLFXBKRAOTSQBIIBW7RR3ZI';
const answer = (status: number, body: unknown) => () =>
  Promise.resolve(new Response(typeof body === 'string' ? body : JSON.stringify(body), { status }));

const item: Outgoing = {
  hash: 'h',
  xdr: 'x',
  expires: 1000,
  toAddress: them,
  asset: 'native',
  amount: '1',
  kind: 'payment',
};

/** A pretend network that can lose answers at any point. */
function pretend(script: {
  submit: SubmitResult[];
  outcome: ('done' | 'failed' | 'missing' | 'down')[];
  time: number[];
}) {
  const log: string[] = [];
  const next = <T>(list: T[]): T => (list.length > 1 ? list.shift()! : list[0]!);
  return {
    log,
    save: () => Promise.resolve(void log.push('saved')),
    wait: () => Promise.resolve(void log.push('wait')),
    horizon: {
      submit: () => Promise.resolve((log.push('submit'), next(script.submit))),
      now: () => Promise.resolve({ time: next(script.time) * 1000 }),
      outcome: () => {
        const result = next(script.outcome);
        return result === 'down' ? Promise.reject(new Unreachable()) : Promise.resolve(result);
      },
    },
  };
}

describe('never paying twice', () => {
  const unknown: SubmitResult = { state: 'unknown' };

  it('saves before it sends', async () => {
    const net = pretend({ submit: [{ state: 'done' }], outcome: ['done'], time: [900] });
    expect(await deliver(item, net)).toEqual({ state: 'done' });
    expect(net.log).toEqual(['saved', 'submit']);
  });

  it('does not send when it could not be saved', async () => {
    const net = pretend({ submit: [{ state: 'done' }], outcome: ['done'], time: [900] });
    const full = { ...net, save: () => Promise.reject(new Error('disk full')) };
    await expect(deliver(item, full)).rejects.toThrow('disk full');
    expect(net.log).toEqual([]);
  });

  it('finds a payment that went through while the answer got lost', async () => {
    const net = pretend({ submit: [unknown], outcome: ['missing', 'down', 'done'], time: [900] });
    expect(await follow(item, net)).toEqual({ state: 'done' });
  });

  it('treats a refusal of an already accepted payment as done', async () => {
    const net = pretend({
      submit: [{ state: 'refused', code: 'tx_bad_seq' }],
      outcome: ['done'],
      time: [900],
    });
    expect(await follow(item, net)).toEqual({ state: 'done' });
  });

  it('does not call it failed when a repeat is refused before the ledger shows the first', async () => {
    const net = pretend({
      submit: [unknown, { state: 'refused', code: 'tx_bad_seq' }],
      outcome: ['missing', 'down', 'missing', 'done'],
      time: [900],
    });
    expect(await deliver(item, net)).toEqual({ state: 'done' });
  });

  it('reports a first refusal at once', async () => {
    const net = pretend({
      submit: [{ state: 'refused', code: 'op_underfunded' }],
      outcome: ['missing'],
      time: [900],
    });
    expect(await deliver(item, net)).toEqual({ state: 'failed', code: 'op_underfunded' });
  });

  it('says expired only when time is up and the ledger has no record', async () => {
    const net = pretend({ submit: [unknown], outcome: ['missing'], time: [900, 1000, 1001] });
    expect(await follow(item, net)).toEqual({ state: 'expired' });
    expect(net.log.filter((entry) => entry === 'submit')).toHaveLength(3);
  });

  it('keeps waiting, and never says expired, while the network is down', async () => {
    const net = pretend({ submit: [unknown], outcome: ['down'], time: [5000] });
    expect(await follow(item, net)).toEqual({ state: 'waiting' });
  });

  it('reads the clock before the ledger, so a late payment is not missed', async () => {
    const order: string[] = [];
    await settle(
      {
        now: () => Promise.resolve((order.push('clock'), { time: 0 })),
        outcome: () => Promise.resolve((order.push('ledger'), 'missing' as const)),
      },
      item,
    );
    expect(order).toEqual(['clock', 'ledger']);
  });
});

describe('Horizon answers', () => {
  const account = {
    id: me,
    sequence: '5',
    subentry_count: 3,
    num_sponsoring: 1,
    num_sponsored: 2,
    data: { 'config.memo_required': 'MQ==' },
    balances: [
      { asset_type: 'liquidity_pool_shares', balance: '1.0' },
      {
        asset_type: 'credit_alphanum4',
        asset_code: 'USDC',
        asset_issuer: them,
        balance: '5.0000001',
        limit: '10.0000000',
        buying_liabilities: '1.0000000',
        selling_liabilities: '2.0000000',
        is_authorized: false,
      },
      {
        asset_type: 'native',
        balance: '7.0',
        buying_liabilities: '0.0',
        selling_liabilities: '0.5',
      },
    ],
  };

  it('reads balances exactly, with reserves, limits and frozen tokens', async () => {
    const state = await createHorizon(answer(200, account)).account(me);
    expect(state).toMatchObject({ reserveEntries: 2, memoRequired: true, sequence: '5' });
    expect(state?.holdings).toEqual([
      {
        asset: { code: 'USDC', issuer: them },
        balance: 50_000_001n,
        locked: 2n * ONE,
        room: 39_999_999n,
        authorized: false,
      },
      {
        asset: { code: 'XLM', issuer: null },
        balance: 7n * ONE,
        locked: 5_000_000n,
        room: null,
        authorized: true,
      },
    ]);
  });

  it('says missing for 404, and unreachable for anything it cannot trust', async () => {
    expect(await createHorizon(answer(404, {})).account(me)).toBeNull();
    for (const fetcher of [
      answer(500, {}),
      answer(429, {}),
      answer(200, '<html>'),
      answer(200, { ...account, id: them }),
      () => Promise.reject(new TypeError('offline')),
    ])
      await expect(createHorizon(fetcher).account(me)).rejects.toThrow(Unreachable);
  });

  it('never treats an odd submit answer as success or failure', async () => {
    for (const fetcher of [
      answer(504, {}),
      answer(200, {}),
      answer(400, {}),
      answer(429, {}),
      () => Promise.reject(new Error()),
    ])
      expect(await createHorizon(fetcher).submit('x')).toEqual({ state: 'unknown' });
    expect(await createHorizon(answer(200, { successful: true })).submit('x')).toEqual({
      state: 'done',
    });
    const codes = { transaction: 'tx_failed', operations: ['op_success', 'op_underfunded'] };
    expect(
      await createHorizon(answer(400, { extras: { result_codes: codes } })).submit('x'),
    ).toEqual({
      state: 'refused',
      code: 'op_underfunded',
    });
  });

  it('keeps the fee offer between sane limits', async () => {
    const fee = (p70: string) => createHorizon(answer(200, { fee_charged: { p70 } })).fee();
    expect(await fee('100')).toBe(1000n);
    expect(await fee('32812')).toBe(32812n);
    expect(await fee('99999999999')).toBe(HIGHEST_FEE);
  });
});

describe('history lines', () => {
  const base = { id: '1', transaction_hash: 'h', created_at: 't', asset_type: 'native' };
  const read = (record: object) => readEntry({ ...base, ...record }, me, POOL);

  it('names each kind of movement', () => {
    expect(read({ type: 'payment', from: me, to: them, amount: '2.0' })).toMatchObject({
      kind: 'sent',
      other: them,
      amount: 2n * ONE,
    });
    expect(read({ type: 'payment', from: them, to: me, amount: '2.0' })).toMatchObject({
      kind: 'received',
      other: them,
    });
    expect(
      read({ type: 'create_account', funder: them, account: me, starting_balance: '1.0' }),
    ).toMatchObject({ kind: 'opened' });
    const pool = (from: string, to: string) => ({
      type: 'invoke_host_function',
      asset_balance_changes: [
        { asset_type: 'native', type: 'transfer', from: me, to: them, amount: '0.1' },
        { asset_type: 'native', type: 'transfer', from, to, amount: '10.0' },
      ],
    });
    expect(read(pool(me, POOL))).toMatchObject({ kind: 'filled', other: null, amount: 10n * ONE });
    expect(read(pool(POOL, me))).toMatchObject({ kind: 'takenOut', other: null });
  });

  it('skips failed payments and other people', () => {
    expect(
      read({ type: 'payment', from: me, to: them, amount: '2', transaction_successful: false }),
    ).toBeNull();
    expect(read({ type: 'payment', from: them, to: them, amount: '2' })).toBeNull();
    expect(read({ type: 'invoke_host_function' })).toBeNull();
  });
});
