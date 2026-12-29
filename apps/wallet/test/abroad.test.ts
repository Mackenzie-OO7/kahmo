import {
  Account,
  Operation,
  TransactionBuilder,
  type Transaction,
} from '@stellar/stellar-sdk/base';
import { HostFunction, SorobanAuthorizationEntry } from '@stellar/stellar-sdk/xdr';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  abroadId,
  CHAINS,
  isAbroad,
  looksForeign,
  parseForeign,
  readAbroad,
} from '../src/abroad/chains.ts';
import { createCircle, type Circle } from '../src/abroad/circle.ts';
import { GOES_ABROAD, MINTER } from '../src/abroad/contracts.ts';
import { checkTrip, expected, MOST_FEE, type AllowedTrip, type Call } from '../src/abroad/guard.ts';
import type { Builder } from '../src/abroad/rpc.ts';
import {
  checkTrips,
  isStuck,
  planAbroad,
  sendAbroad,
  withRoom,
  type Helpers,
} from '../src/abroad/send.ts';
import { newPhrase } from '../src/keys/derive.ts';
import { ONE } from '../src/lib/money.ts';
import { packNotes, readNotes, withNotes } from '../src/state/notes.ts';
import { NotAllowed } from '../src/stellar/contractCall.ts';
import { readEntry, Unreachable, type Horizon } from '../src/stellar/horizon.ts';
import { NETWORK, XLM } from '../src/stellar/network.ts';
import type { AccountState } from '../src/stellar/payment.ts';
import { makeWallet, PIN, POOL } from './helpers.ts';

const pin = { pin: PIN };
const BASE = CHAINS.find(({ domain }) => domain === 6)!;
const OP = CHAINS.find(({ domain }) => domain === 2)!;
/** The examples written in EIP-55 itself. */
const EXAMPLES = [
  '0x52908400098527886E0F7030069857D2E4169EE7',
  '0x8617E340B3D01FA5F11F306F4090FD50E238070D',
  '0xde709f2102306220921060314715629080e2fb77',
  '0x27b1fdb04752bbc536007a920d24acb045561c26',
  '0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAed',
  '0xfB6916095ca1df60bB79Ce92cE3Ea74c37c5d359',
  '0xdbF03B407c01E7cD3CBea99509d93f8DDDC8C6FB',
  '0xD1220A0cf47c7B9Be7A2E6BA89F429762e7b9aDb',
];
const ADA = EXAMPLES[4]!;
const ada = abroadId({ chain: BASE, address: ADA });

describe('an address on another chain', () => {
  it('reads the examples of EIP-55, with or without their capitals', () => {
    for (const address of EXAMPLES) {
      expect(parseForeign(address)).toEqual({ ok: true, address });
      expect(parseForeign(` ${address.toLowerCase()}\n`)).toEqual({ ok: true, address });
      expect(parseForeign(address.slice(2).toUpperCase())).toEqual({ ok: true, address });
    }
  });

  it('catches any one wrong letter when the capitals are there', () => {
    void fc.assert(
      fc.property(fc.nat(39), fc.nat(14), (at, by) => {
        const digits = '0123456789abcdef';
        const old = ADA[at + 2]!;
        const next = digits[(digits.indexOf(old.toLowerCase()) + 1 + by) % 16]!;
        const wrong = ADA.slice(0, at + 2) + next + ADA.slice(at + 3);
        expect(parseForeign(wrong).ok).toBe(false);
      }),
      { numRuns: 200 },
    );
  });

  it('knows a private key, and refuses everything else', () => {
    const key = 'ab'.repeat(32);
    for (const text of [key, `0x${key}`, ` 0X${key.toUpperCase()} `])
      expect(parseForeign(text)).toEqual({ ok: false, problem: 'secret' });
    for (const text of ['', '0x', ADA.slice(0, -1), `${ADA}0`, `0x${'0'.repeat(40)}`, '0xhello'])
      expect(parseForeign(text)).toEqual({ ok: false, problem: 'invalid' });
    expect(looksForeign(ADA)).toBe(true);
    expect(looksForeign('GDMG4')).toBe(false);
  });

  it('is kept together with its chain', () => {
    expect(ada).toBe(`6:${ADA}`);
    expect(readAbroad(ada)).toEqual({ chain: BASE, address: ADA });
    for (const odd of [ADA, `99:${ADA}`, `6:${ADA.toLowerCase()}`, `6:${ADA}1`, '6:', 'GABC'])
      expect(isAbroad(odd)).toBe(false);
    expect(new Set(CHAINS.map(({ domain }) => domain)).size).toBe(CHAINS.length);
    expect(new Set(CHAINS.map(({ place }) => place)).size).toBe(CHAINS.length);
    for (const { name, place } of CHAINS) expect(place[0]).toBe(name[0]);
  });
});

const json = (body: unknown, status = 200) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));
const fees = (minimumFee: number, med: unknown) => [
  { finalityThreshold: 1000, minimumFee: 9, forwardFee: { med: 1 } },
  { finalityThreshold: 2000, minimumFee, forwardFee: { low: 1, med, high: 9 } },
];

describe('what Circle says', () => {
  it('always leaves at least the amount for the receiver', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.bigInt(1n, 10n ** 12n),
        fc.integer({ min: 0, max: 1400 }),
        fc.nat(5_000_000),
        async (units, hundredths, med) => {
          const amount = units * 10n;
          const circle = createCircle(() => json(fees(hundredths / 100, med)));
          const shipping = await circle.shipping(6, amount);
          expect(shipping % 10n).toBe(0n);
          const all = (amount + shipping) / 10n;
          const share = (all * BigInt(hundredths) + 999_999n) / 1_000_000n;
          const kept = share + BigInt(med);
          expect(all - kept).toBeGreaterThanOrEqual(units);
          expect(all - kept).toBeLessThanOrEqual(units + 2n);
        },
      ),
    );
  });

  it('asks for the right chain and trusts nothing odd', async () => {
    const asked: string[] = [];
    const circle = createCircle((url) => (asked.push(url), json(fees(0, 60_500))));
    expect(await circle.shipping(6, ONE)).toBe(605_000n);
    expect(asked).toEqual([
      'https://iris-api-sandbox.circle.com/v2/burn/USDC/fees/27/6?forward=true',
    ]);
    for (const body of [{}, [], [null], fees(0, '5'), fees(0, -1), fees(0, 0.5), fees(-1, 5)])
      await expect(createCircle(() => json(body)).shipping(6, ONE)).rejects.toThrow(Unreachable);
    await expect(createCircle(() => json({}, 500)).shipping(6, ONE)).rejects.toThrow(Unreachable);
    const down = createCircle(() => Promise.reject(new Error('offline')));
    await expect(down.delivery('h')).rejects.toThrow(Unreachable);
  });

  it('knows how far a delivery is', async () => {
    const state = (body: unknown, status = 200) =>
      createCircle(() => json(body, status)).delivery('h');
    expect(await state({}, 404)).toBeNull();
    expect(await state({ messages: [] })).toBeNull();
    expect(await state({ messages: [{ status: 'pending_confirmations' }] })).toBe('going');
    expect(await state({ messages: [{ forwardState: 'PENDING' }] })).toBe('going');
    expect(await state({ messages: [{ forwardState: 'FAILED' }] })).toBe('failed');
    for (const forwardState of ['CONFIRMED', 'COMPLETE'])
      expect(await state({ messages: [{ forwardState }] })).toBe('there');
  });
});

const asScVal = (args: unknown) => JSON.parse(JSON.stringify(args)) as never;

/** What the network would hand back for a call, with `twist` standing in for a dishonest one. */
function built(
  from: { address: string; sequence: string },
  { contract, name, args }: Call,
  twist: { fee?: string; inner?: unknown[]; signedArgs?: unknown[]; ends?: number } = {},
): string {
  const call = { contract_address: contract, function_name: name, args };
  const root = {
    function: { contract_fn: { ...call, args: twist.signedArgs ?? args } },
    sub_invocations: twist.inner ?? [],
  };
  return new TransactionBuilder(new Account(from.address, from.sequence), {
    fee: twist.fee ?? '60000',
    networkPassphrase: NETWORK.passphrase,
    timebounds: { minTime: 0, maxTime: twist.ends ?? 1_800_000_120 },
  })
    .addOperation(
      Operation.invokeHostFunction({
        func: HostFunction.fromJson(asScVal({ invoke_contract: call })),
        auth: [
          SorobanAuthorizationEntry.fromJson(
            asScVal({ credentials: 'source_account', root_invocation: root }),
          ),
        ],
      }),
    )
    .build()
    .toXDR();
}

describe('what may be signed to send abroad', () => {
  const me = 'GA5WUJ54Z23KILLCUOUNAKTPBVZWKMQVO4O6EQ5GHLAERIMLLHNCSKYH';
  const from = { address: me, sequence: '7' };
  const allow: AllowedTrip = { act: 'allow', me, amount: 206n * 1_000_000n, until: 5000 };
  const ship: AllowedTrip = {
    act: 'ship',
    me,
    amount: 206n * 1_000_000n,
    to: { chain: BASE, address: ADA },
    shipping: 6_000_000n,
  };

  it('is exactly the two calls that were agreed to', () => {
    checkTrip(built(from, expected(allow)), allow);
    checkTrip(built(from, expected(ship)), ship);
    const { args } = expected(ship);
    expect(args[3]).toEqual({ bytes: `${'0'.repeat(24)}${ADA.slice(2).toLowerCase()}` });
    expect(args[5]).toEqual({ bytes: '0'.repeat(64) });
    expect(args[8]).toEqual({ bytes: `636374702d666f7277617264${'0'.repeat(40)}` });
  });

  it('refuses a change to any argument', () => {
    for (const allowed of [allow, ship]) {
      const call = expected(allowed);
      const other: Record<string, unknown> = {
        address: 'GCJOJQV2JK7RVRSD64WPIWETTAKIMJA3HC7MLZ3VURDQTWIWL27ZFMUJ',
        i128: '1',
        u32: 9,
        bytes: 'ab'.repeat(32),
      };
      call.args.forEach((arg, at) => {
        const [kind] = Object.keys(arg as object) as [string];
        const args = call.args.with(at, { [kind]: other[kind] });
        expect(() => checkTrip(built(from, { ...call, args }), allowed), `argument ${at}`).toThrow(
          NotAllowed,
        );
      });
    }
    const elsewhere = { ...ship, to: { chain: OP, address: ADA } } as AllowedTrip;
    expect(() => checkTrip(built(from, expected(ship)), elsewhere)).toThrow('other arguments');
  });

  it('refuses another contract, more permissions, a high fee and no end', () => {
    const call = expected(ship);
    const refuse = (xdr: string, why: string) => expect(() => checkTrip(xdr, ship)).toThrow(why);
    refuse(built(from, { ...call, name: 'deposit_for_burn' }), 'wrong contract');
    refuse(built(from, expected(allow)), 'wrong contract');
    refuse(built(from, call, { fee: String(MOST_FEE + 1n) }), 'fee too high');
    refuse(built(from, call, { ends: 0 }), 'never expires');
    const transfer = {
      function: {
        contract_fn: { contract_address: MINTER, function_name: 'transfer', args: [] },
      },
      sub_invocations: [],
    };
    refuse(built(from, call, { inner: [transfer] }), 'permits something else');
    const stranger = { address: 'GCJOJQV2JK7RVRSD64WPIWETTAKIMJA3HC7MLZ3VURDQTWIWL27ZFMUJ' };
    refuse(built({ ...from, ...stranger }, call), 'wrong account');
  });
});

/** A wallet, a ledger and Circle, all of which do as they are told. */
async function sender(
  change: { horizon?: Partial<Horizon>; circle?: Partial<Circle>; builder?: Partial<Builder> } = {},
) {
  const sent: Transaction[] = [];
  const usdc = { balance: 50n * ONE };
  const account = (address: string): AccountState => ({
    address,
    sequence: String(7 + sent.length),
    reserveEntries: 1,
    memoRequired: false,
    holdings: [
      { asset: XLM, balance: 100n * ONE, locked: 0n, room: null, authorized: true },
      {
        asset: GOES_ABROAD,
        balance: usdc.balance,
        locked: 0n,
        room: 1000n * ONE,
        authorized: true,
      },
    ],
  });
  const horizon: Horizon = {
    account: (address) => Promise.resolve(account(address)),
    crates: () => Promise.resolve([]),
    crate: () => Promise.resolve(null),
    history: () => Promise.resolve([]),
    now: () => Promise.resolve({ time: 1_800_000_000_000 }),
    fee: () => Promise.resolve(1000n),
    token: () => Promise.resolve(null),
    submit: (xdr) => {
      sent.push(TransactionBuilder.fromXDR(xdr, NETWORK.passphrase) as Transaction);
      return Promise.resolve({ state: 'done' });
    },
    outcome: () => Promise.resolve('missing'),
    askFaucet: () => Promise.resolve(),
    ...change.horizon,
  };
  const wallet = await makeWallet({ phrase: newPhrase(), horizon });
  await wallet.savePerson(ada);
  await wallet.markChecked(ada);
  const helpers: Helpers = {
    circle: {
      shipping: () => Promise.resolve(600_000n),
      delivery: () => Promise.resolve('going'),
      ...change.circle,
    },
    open: () =>
      Promise.resolve({
        ledger: () => Promise.resolve(1000),
        build: (from, _now, call) => Promise.resolve(built(from, call)),
        ...change.builder,
      }),
  };
  const names = () =>
    sent.map(
      (tx) =>
        (
          JSON.parse(JSON.stringify((tx.operations[0] as Operation.InvokeHostFunction).func)) as {
            invoke_contract: { function_name: string };
          }
        ).invoke_contract.function_name,
    );
  return { wallet, helpers, names, sent, usdc };
}
const agreed = { to: ada, amount: 20n * ONE, shipping: 600_000n };

describe('sending abroad', () => {
  it('allows and then hands over, in that order, with one code', async () => {
    const { wallet, helpers, names, sent } = await sender();
    expect(await planAbroad(wallet, ada, agreed.amount, helpers)).toBe(630_000n);
    expect(await sendAbroad(wallet, pin, agreed, helpers)).toEqual({ state: 'done' });
    expect(names()).toEqual(['approve', 'deposit_for_burn_with_hook']);
    expect(sent.map(({ sequence }) => sequence)).toEqual(['8', '9']);
    expect(wallet.view.book).toMatchObject({
      outbox: null,
      trips: [{ to: ada, there: false }],
    });
  });

  it('shows a price that still holds when it has moved a little', async () => {
    expect(withRoom(0n)).toBe(0n);
    expect(withRoom(539_930n)).toBe(570_000n);
    await fc.assert(
      fc.property(fc.bigInt(1n, 10_000n * ONE), (price) => {
        const shown = withRoom(price);
        expect(shown % 10_000n).toBe(0n);
        expect(shown * 100n).toBeGreaterThanOrEqual(price * 105n);
        expect(shown * 100n).toBeLessThan(price * 105n + 1_000_000n);
      }),
    );
    let price = 600_000n;
    const all = await sender({ circle: { shipping: () => Promise.resolve(price) } });
    const { wallet, helpers, names, usdc } = all;
    const shipping = await planAbroad(wallet, ada, agreed.amount, helpers);
    // Exactly enough for what was agreed to. Room on top of the new price would not fit.
    usdc.balance = agreed.amount + shipping;
    price = shipping;
    expect(await sendAbroad(wallet, pin, { ...agreed, shipping }, helpers)).toEqual({
      state: 'done',
    });
    expect(names()).toEqual(['approve', 'deposit_for_burn_with_hook']);
  });

  it('stops before anything is signed when it can not work', async () => {
    const { wallet, helpers, sent, usdc } = await sender();
    const plan = (amount: bigint) => planAbroad(wallet, ada, amount, helpers);
    await expect(plan(ONE + 1n)).rejects.toMatchObject({ problem: 'abroadDecimals' });
    // Enough for the amount, but not for the shipping too.
    usdc.balance = 20n * ONE;
    await expect(plan(20n * ONE)).rejects.toMatchObject({ problem: 'notEnough' });
    usdc.balance = 50n * ONE;
    const cheaper = { ...agreed, shipping: 599_990n };
    await expect(sendAbroad(wallet, pin, cheaper, helpers)).rejects.toMatchObject({
      problem: 'abroadPrice',
    });
    await expect(sendAbroad(wallet, { pin: '999111' }, agreed, helpers)).rejects.toThrow();
    const stranger = abroadId({ chain: OP, address: ADA });
    await expect(sendAbroad(wallet, pin, { ...agreed, to: stranger }, helpers)).rejects.toThrow(
      'not checked',
    );
    expect(sent).toEqual([]);
    expect(wallet.view.book!.trips).toBeUndefined();
  });

  it('is never paid by accident as if it were a Stellar address', async () => {
    const { wallet, sent } = await sender();
    const { amount } = agreed;
    await expect(
      wallet.pay(pin, { toAddress: ada, asset: GOES_ABROAD, amount, memo: '' }),
    ).rejects.toThrow();
    await expect(
      wallet.sendCrate(pin, { toAddress: ada, asset: GOES_ABROAD, amount }),
    ).rejects.toThrow();
    expect(sent).toEqual([]);
  });

  it('puts something aside only after it has left for certain', async () => {
    const { wallet, helpers, names } = await sender();
    const seen: unknown[] = [];
    const after = (key: { publicKey(): string }) => {
      seen.push(key.publicKey(), names(), wallet.view.book!.outbox);
      return Promise.resolve();
    };
    expect(await sendAbroad(wallet, pin, agreed, helpers, after)).toEqual({ state: 'done' });
    const both = ['approve', 'deposit_for_burn_with_hook'];
    expect(seen).toEqual([wallet.view.book!.mainAddress, both, null]);
  });

  it.each([1, 2])('puts nothing aside when step %i is refused', async (step) => {
    let calls = 0;
    const { wallet, helpers } = await sender({
      horizon: {
        submit: () =>
          Promise.resolve(
            ++calls === step ? { state: 'refused', code: 'tx_failed' } : { state: 'done' },
          ),
      },
    });
    let ran = false;
    const after = () => Promise.resolve((ran = true));
    expect(await sendAbroad(wallet, pin, agreed, helpers, after)).toMatchObject({
      state: 'failed',
    });
    expect([calls, ran]).toEqual([step, false]);
  });

  it('hands nothing over when the first step fails', async () => {
    const { wallet, helpers, names } = await sender({
      horizon: { submit: () => Promise.resolve({ state: 'refused', code: 'tx_bad_seq' }) },
    });
    expect(await sendAbroad(wallet, pin, agreed, helpers)).toMatchObject({ state: 'failed' });
    expect(names()).toEqual([]);
    expect(wallet.view.book).toMatchObject({ outbox: null });
    expect(wallet.view.book!.trips).toBeUndefined();
  });

  it('refuses when the network changes what is asked for', async () => {
    const { wallet, helpers, names } = await sender({
      builder: {
        build: (from, _now, call) =>
          Promise.resolve(
            built(from, {
              ...call,
              args: call.args.map((arg) =>
                JSON.stringify(arg).includes(ADA.slice(2).toLowerCase())
                  ? { bytes: 'ab'.repeat(32) }
                  : arg,
              ),
            }),
          ),
      },
    });
    await expect(sendAbroad(wallet, pin, agreed, helpers)).rejects.toThrow('other arguments');
    expect(names()).toEqual(['approve']);
    expect(wallet.view.book).toMatchObject({ outbox: null });
  });

  it('is written down before it leaves, and survives a page that closes', async () => {
    let calls = 0;
    const { wallet, helpers } = await sender({
      horizon: {
        submit: () =>
          ++calls === 1 ? Promise.resolve({ state: 'done' }) : new Promise(() => undefined),
      },
    });
    void sendAbroad(wallet, pin, agreed, helpers);
    await expect.poll(() => calls, { timeout: 20_000 }).toBe(2);
    const { outbox, trips } = wallet.view.book!;
    expect(outbox).toMatchObject({ kind: 'abroad', toAddress: ada });
    expect(trips).toMatchObject([{ hash: outbox!.hash, to: ada }]);
    // While Stellar has not answered, the trip is left alone, and nothing else can be sent.
    await checkTrips(wallet, {
      circle: { ...helpers.circle, delivery: () => Promise.reject(new Error('asked')) },
    });
    expect(wallet.view.book!.trips).toEqual(trips);
    await expect(sendAbroad(wallet, pin, agreed, helpers)).rejects.toMatchObject({
      problem: 'busy',
    });
  });
});

describe('following a delivery', () => {
  const after = async (delivery: Circle['delivery'], outcome: 'done' | 'missing' = 'done') => {
    const { wallet, helpers } = await sender({
      circle: { delivery },
      horizon: { outcome: () => Promise.resolve(outcome) },
    });
    await sendAbroad(wallet, pin, agreed, helpers);
    await checkTrips(wallet, helpers);
    return wallet.view.book!.trips!;
  };

  it('ends when Circle has delivered it', async () => {
    expect(await after(() => Promise.resolve('there'))).toMatchObject([{ there: true }]);
    expect(await after(() => Promise.resolve('going'))).toMatchObject([{ there: false }]);
  });

  it('says so when it failed, and still notices when it gets there after all', async () => {
    let state: 'going' | 'there' | 'failed' = 'failed';
    const { wallet, helpers } = await sender({
      circle: { delivery: () => Promise.resolve(state) },
    });
    await sendAbroad(wallet, pin, agreed, helpers);
    const now = async () => {
      await checkTrips(wallet, helpers);
      return wallet.view.book!.trips![0]!;
    };
    expect(isStuck(wallet.view.book!.trips![0]!)).toBe(false);
    expect(isStuck(await now())).toBe(true);
    state = 'going';
    expect(isStuck(await now())).toBe(false);
    state = 'failed';
    expect(isStuck(await now())).toBe(true);
    state = 'there';
    expect(await now()).toMatchObject({ there: true, failed: false });
    expect(isStuck(await now())).toBe(false);
  });

  it('is stuck when there is no word for a quarter of an hour, whatever the reason', () => {
    const trip = { hash: 'h', to: ada, at: 0, there: false };
    expect(isStuck(trip, 15 * 60_000)).toBe(false);
    expect(isStuck(trip, 15 * 60_000 + 1)).toBe(true);
    expect(isStuck({ ...trip, there: true }, 1e12)).toBe(false);
  });

  it('keeps waiting while nobody knows, and drops what never happened', async () => {
    expect(await after(() => Promise.resolve(null))).toHaveLength(1);
    expect(await after(() => Promise.reject(new Unreachable()))).toHaveLength(1);
    expect(await after(() => Promise.resolve(null), 'missing')).toHaveLength(0);
  });
});

describe('someone abroad in the books', () => {
  it('has one name for each chain, and is in the names file', async () => {
    const { wallet } = await sender();
    const twin = abroadId({ chain: OP, address: ADA });
    await wallet.savePerson(twin);
    expect(wallet.nameOf(twin)).not.toBe(wallet.nameOf(ada));
    const book = wallet.view.book!;
    const notes = await readNotes(book, await packNotes(book));
    expect(withNotes({ ...book, people: [] }, notes).people).toEqual(book.people);
  });

  it('is not named by the ledger, which only knows about Circle', () => {
    const me = 'GA5WUJ54Z23KILLCUOUNAKTPBVZWKMQVO4O6EQ5GHLAERIMLLHNCSKYH';
    const usdc = { asset_type: 'credit_alphanum4', asset_code: 'USDC', amount: '20.0600000' };
    const issuer = { asset_issuer: GOES_ABROAD.issuer };
    const record = {
      id: '1',
      transaction_hash: 'h',
      created_at: '2026-12-28T00:00:00Z',
      type: 'invoke_host_function',
      asset_balance_changes: [
        { ...usdc, ...issuer, type: 'transfer', from: me, to: MINTER },
        { ...usdc, ...issuer, type: 'burn', from: MINTER },
      ],
    };
    expect(readEntry(record, me, POOL)).toMatchObject({
      kind: 'sent',
      abroad: true,
      other: null,
      amount: 200_600_000n,
    });
  });
});
