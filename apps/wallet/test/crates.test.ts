import { TransactionBuilder } from '@stellar/stellar-sdk/base';
import { describe, expect, it } from 'vitest';
import { newPhrase } from '../src/keys/derive.ts';
import { ONE } from '../src/lib/money.ts';
import {
  buildCrate,
  canOpen,
  crateProblem,
  openProblem,
  opensFrom,
  readCrate,
  type Crate,
} from '../src/stellar/crates.ts';
import {
  createHorizon,
  readEntry,
  type Horizon,
  type SubmitResult,
} from '../src/stellar/horizon.ts';
import { NETWORK, XLM, type Asset } from '../src/stellar/network.ts';
import type { AccountState, PaymentPlan } from '../src/stellar/payment.ts';
import { makeWallet, PIN } from './helpers.ts';

const ADA = 'GA5WUJ54Z23KILLCUOUNAKTPBVZWKMQVO4O6EQ5GHLAERIMLLHNCSKYH';
const OBI = 'GCJOJQV2JK7RVRSD64WPIWETTAKIMJA3HC7MLZ3VURDQTWIWL27ZFMUJ';
const LOGS = {
  code: 'USDC',
  issuer: 'GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5',
} satisfies Asset;
const ID = `00000000${'ab'.repeat(32)}`;
const before = (seconds: number) => ({ abs_before_epoch: String(seconds) });
const always = { unconditional: true };

describe('the rule on a crate', () => {
  it('follows every kind Stellar has', () => {
    const now = 1_000_000;
    expect(canOpen(always, now)).toBe(true);
    expect(canOpen(before(1001), now)).toBe(true);
    expect(canOpen(before(1000), now)).toBe(false);
    expect(canOpen({ not: before(1000) }, now)).toBe(true);
    expect(canOpen({ not: before(1001) }, now)).toBe(false);
    expect(canOpen({ and: [always, before(999)] }, now)).toBe(false);
    expect(canOpen({ and: [{ not: before(999) }, before(1001)] }, now)).toBe(true);
    expect(canOpen({ or: [before(999), always] }, now)).toBe(true);
    expect(canOpen({ or: [before(999), before(998)] }, now)).toBe(false);
  });

  it('says no to anything it can not read, even turned around', () => {
    for (const odd of [
      undefined,
      null,
      {},
      { later: 1 },
      { abs_before_epoch: 'soon' },
      { and: [] },
    ])
      for (const rule of [odd, { not: odd }, { not: { not: odd } }, { or: [odd, always] }])
        expect(canOpen(rule, 1)).toBe(false);
  });

  it('knows from when a crate can be taken back', () => {
    expect(opensFrom({ not: before(1000) })).toBe(1_000_000);
    expect(opensFrom(always)).toBeNull();
    expect(opensFrom({ not: always })).toBeNull();
  });
});

const record = {
  id: ID,
  asset: `USDC:${LOGS.issuer}`,
  amount: '20.5000000',
  sponsor: ADA,
  last_modified_time: '2026-12-27T13:31:10Z',
  claimants: [
    { destination: OBI, predicate: always },
    { destination: ADA, predicate: { not: before(1_800_000_000) } },
  ],
};

it('reads a crate from either side, and drops what makes no sense', () => {
  expect(readCrate(record, OBI)).toEqual({
    id: ID,
    asset: LOGS,
    amount: 205_000_000n,
    from: ADA,
    to: ADA,
    time: record.last_modified_time,
    rule: always,
  });
  expect(readCrate(record, ADA)).toMatchObject({ from: ADA, to: OBI });
  expect(readCrate({ ...record, asset: 'native' }, OBI)?.asset).toEqual(XLM);
  expect(readCrate(record, LOGS.issuer)).toBeNull();
  for (const bad of [{ id: '../accounts' }, { asset: 'USDC' }, { sponsor: 3 }, { claimants: null }])
    expect(readCrate({ ...record, ...bad }, OBI)).toBeNull();
});

const account = (address: string, xlm: bigint, logs: bigint | null): AccountState => ({
  address,
  sequence: '7',
  reserveEntries: logs === null ? 0 : 1,
  memoRequired: false,
  holdings: [
    ...(logs === null
      ? []
      : [{ asset: LOGS, balance: logs, locked: 0n, room: 100n * ONE, authorized: true }]),
    { asset: XLM, balance: xlm, locked: 0n, room: null, authorized: true },
  ],
});
const plan = (change: Partial<PaymentPlan> = {}): PaymentPlan => ({
  from: account(ADA, 100n * ONE, 50n * ONE),
  to: account(OBI, 100n * ONE, null),
  toAddress: OBI,
  asset: LOGS,
  amount: 20n * ONE,
  fee: 1000n,
  memo: '',
  ...change,
});

describe('sending a crate', () => {
  it('lets someone without room for the token have it, which a payment can not', () => {
    expect(crateProblem(plan())).toBeNull();
  });

  it('stops what would fail or be lost', () => {
    const cases: [Partial<PaymentPlan>, string][] = [
      [{ toAddress: ADA }, 'self'],
      [{ to: null }, 'receiverMissing'],
      [{ to: { ...account(OBI, ONE, null), memoRequired: true } }, 'crateNotTaken'],
      [{ amount: 51n * ONE }, 'notEnough'],
      [{ from: account(ADA, 25n * (ONE / 10n), 50n * ONE) }, 'crateRoom'],
      [{ to: account(OBI, 5n * ONE, 1n), amount: 101n * ONE }, 'notEnough'],
      [
        {
          from: account(ADA, 100n * ONE, 500n * ONE),
          to: account(OBI, ONE, 1n),
          amount: 101n * ONE,
        },
        'receiverFull',
      ],
    ];
    for (const [change, problem] of cases) expect(crateProblem(plan(change))).toBe(problem);
  });

  it('keeps the reserve and the fee out of the most that can go in', () => {
    // 1 XLM stays for the account, 1 for the crate, and the fee.
    const from = account(ADA, 10n * ONE, null);
    const most = 8n * ONE - 1000n;
    expect(crateProblem(plan({ from, asset: XLM, amount: most }))).toBeNull();
    expect(crateProblem(plan({ from, asset: XLM, amount: most + 1n }))).toBe('notEnough');
  });

  it('writes the receiver first, and the sender only after a week', () => {
    const tx = buildCrate(plan(), 1_800_000_000_000);
    const again = TransactionBuilder.fromXDR(tx.toXDR(), NETWORK.passphrase);
    expect(again.operations).toHaveLength(1);
    const [operation] = again.operations;
    if (operation?.type !== 'createClaimableBalance') throw new Error('wrong kind');
    expect(operation.amount).toBe('20.0000000');
    expect(operation.asset.getIssuer()).toBe(LOGS.issuer);
    expect(operation.claimants.map(({ destination }) => destination)).toEqual([OBI, ADA]);
    const [theirs, mine] = operation.claimants.map(({ predicate }) => predicate);
    expect(theirs).toMatchObject({ type: 'claimPredicateUnconditional' });
    expect(mine).toMatchObject({
      type: 'claimPredicateNot',
      notPredicate: { type: 'claimPredicateBeforeRelativeTime', relBefore: 7n * 24n * 60n * 60n },
    });
  });
});

const crate = readCrate(record, OBI)!;

it('stops opening what the account can not take', () => {
  const open = (from: AccountState) => openProblem(from, crate, 1000n);
  expect(open(account(OBI, 5n * ONE, 0n))).toBeNull();
  expect(open(account(OBI, 5n * ONE, null))).toBe('noHolding');
  expect(open(account(OBI, ONE, 0n))).toBe('noFeeMoney');
  const full = account(OBI, 5n * ONE, 0n);
  full.holdings[0]!.room = ONE;
  expect(open(full)).toBe('crateFull');
  full.holdings[0]!.authorized = false;
  expect(open(full)).toBe('frozen');
});

describe('crates in the wallet', () => {
  const pin = { pin: PIN };
  async function opened(found: (me: string) => Crate | null) {
    const sent: string[] = [];
    const horizon: Horizon = {
      account: (address) => Promise.resolve(account(address, 100n * ONE, 0n)),
      history: () => Promise.resolve([]),
      crates: (me) => Promise.resolve([found(me)].filter((one) => one !== null)),
      crate: (_, me) => Promise.resolve(found(me)),
      now: () => Promise.resolve({ time: 1_700_000_000_000 }),
      fee: () => Promise.resolve(1000n),
      token: () => Promise.resolve(null),
      submit: (xdr) => Promise.resolve<SubmitResult>((sent.push(xdr), { state: 'done' })),
      outcome: () => Promise.resolve('missing'),
      askFaucet: () => Promise.resolve(),
    };
    const wallet = await makeWallet({ phrase: newPhrase(), horizon });
    await wallet.refresh();
    return { wallet, sent };
  }

  it('opens exactly the crate that was shown', async () => {
    const { wallet, sent } = await opened(() => crate);
    expect(wallet.view.crates).toEqual([crate]);
    expect(wallet.nameOf(ADA)).not.toBe('');
    expect(await wallet.openCrate(pin, crate)).toEqual({ state: 'done' });
    const tx = TransactionBuilder.fromXDR(sent[0]!, NETWORK.passphrase);
    expect(tx.operations).toMatchObject([{ type: 'claimClaimableBalance', balanceId: ID }]);
    wallet.lock();
    expect(wallet.view.crates).toEqual([]);
  });

  it('signs nothing for a crate that is gone, changed, or not open yet', async () => {
    const early = { ...crate, rule: { not: before(1_800_000_000) } };
    for (const [found, problem] of [
      [null, 'crateGone'],
      [early, 'crateGone'],
      [{ ...crate, amount: 1n }, 'crate changed'],
      [{ ...crate, asset: XLM }, 'crate changed'],
    ] as const) {
      const { wallet, sent } = await opened(() => found);
      await expect(wallet.openCrate(pin, crate)).rejects.toThrow(problem);
      expect(sent).toEqual([]);
    }
  });

  it('sends one only to someone whose address was checked', async () => {
    const { wallet, sent } = await opened(() => null);
    const agreed = { toAddress: OBI, asset: XLM, amount: ONE };
    await wallet.savePerson(OBI);
    await expect(wallet.sendCrate(pin, agreed)).rejects.toThrow('not checked');
    await wallet.markChecked(OBI);
    expect(await wallet.sendCrate(pin, agreed)).toEqual({ state: 'done' });
    expect(sent).toHaveLength(1);
  });

  it('gives goods a name only once someone looks inside', async () => {
    const odd = { ...crate, asset: { code: 'FREE', issuer: OBI } };
    const { wallet } = await opened(() => odd);
    expect(wallet.view.book!.tokens).toEqual([]);
    await wallet.dressCrate(odd);
    expect(wallet.view.book!.tokens).toHaveLength(1);
  });
});

describe('crates in the history', () => {
  const base = {
    id: '7',
    transaction_hash: 'aa',
    created_at: '2026-12-27T13:31:10Z',
    transaction_successful: true,
  };
  const made = {
    ...base,
    type: 'create_claimable_balance',
    source_account: ADA,
    asset: 'native',
    amount: '3.0000000',
    claimants: record.claimants,
  };

  it('shows the sender what they sent, and never spoils it for the receiver', () => {
    expect(readEntry(made, ADA, 'C')).toMatchObject({
      kind: 'crateSent',
      other: OBI,
      asset: XLM,
      amount: 3n * ONE,
    });
    expect(readEntry(made, OBI, 'C')).toBeNull();
  });

  it('looks up what was inside once, and keeps the line if that fails', async () => {
    const claim = { ...base, type: 'claim_claimable_balance', claimant: OBI, balance_id: ID };
    const asked: string[] = [];
    let broken = true;
    const horizon = createHorizon((url) => {
      asked.push(url);
      const effects = [
        { type: 'claimable_balance_claimed', asset: 'native', amount: '3.0000000' },
        { type: 'claimable_balance_sponsorship_removed', former_sponsor: ADA },
      ];
      const list = url.includes('/effects') ? effects : [claim];
      return url.includes('/effects') && broken
        ? Promise.reject(new Error('offline'))
        : Promise.resolve(Response.json({ _embedded: { records: list } }));
    });
    expect(await horizon.history(OBI, 'C')).toMatchObject([{ kind: 'other', amount: null }]);
    broken = false;
    const full = [{ kind: 'crateOpened', other: ADA, asset: XLM, amount: 3n * ONE }];
    expect(await horizon.history(OBI, 'C')).toMatchObject(full);
    expect(await horizon.history(OBI, 'C')).toMatchObject(full);
    expect(asked.filter((url) => url.includes('/effects'))).toHaveLength(2);
  });
});
