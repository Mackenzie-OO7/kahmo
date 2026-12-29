import {
  Account,
  Keypair,
  Operation,
  TransactionBuilder,
  type Transaction,
} from '@stellar/stellar-sdk/base';
import { HostFunction, SorobanAuthorizationEntry } from '@stellar/stellar-sdk/xdr';
import { describe, expect, it } from 'vitest';
import { newPhrase } from '../src/keys/derive.ts';
import { WrongPin } from '../src/keys/vault.ts';
import { ONE } from '../src/lib/money.ts';
import { GOALS, SPEND_SAVE, USDC } from '../src/savings/contracts.ts';
import { checkSaving, type AllowedSaving } from '../src/savings/guard.ts';
import type { Kit, Sign } from '../src/savings/kit.ts';
import { canTake, farEnough, goalNumbers, Savings, type Goal } from '../src/savings/savings.ts';
import type { Wallet } from '../src/state/wallet.ts';
import { NotAllowed } from '../src/stellar/contractCall.ts';
import { readEntry, Unreachable, type Horizon } from '../src/stellar/horizon.ts';
import { NETWORK, XLM } from '../src/stellar/network.ts';
import type { AccountState } from '../src/stellar/payment.ts';
import real from './fixtures/savings-transactions.json' with { type: 'json' };
import { makeWallet, memoryDisk, PIN, POOL } from './helpers.ts';

const { goal, rule, later } = real;
const other = rule.me;
const pin = { pin: PIN };
const settings = { percentBps: 1000, roundUp: ONE, goalId: null, day: rule.day };

/** Real transactions from testnet, and what was agreed to for each. */
const newGoal = {
  act: 'newGoal',
  me: goal.me,
  target: 4n * ONE,
  deadline: goal.deadline,
  cadence: goal.cadence,
  shut: true,
} as const;
const addTo = { act: 'addTo', me: goal.me, goalId: BigInt(goal.goalId), amount: 3n * ONE } as const;
const takeBack = { act: 'takeBack', me: goal.me, goalId: BigInt(goal.goalId) } as const;
const startRule = { act: 'startRule', me: rule.me, rule: settings } as const;
const changeRule = {
  act: 'changeRule',
  me: rule.me,
  rule: { ...settings, goalId: BigInt(rule.goalId) },
} as const;
const pay = {
  act: 'payAndSave',
  me: rule.me,
  to: rule.to,
  amount: 12_500_000n,
  most: 8_750_000n,
} as const;
const openPile = { act: 'openPile', me: rule.me, amount: 8_750_000n } as const;
const endRule = { act: 'endRule', me: rule.me } as const;

const open = (xdr: string) => TransactionBuilder.fromXDR(xdr, NETWORK.passphrase) as Transaction;
/** Saved for a payment that went to another chain a moment before. */
const saveFor = {
  act: 'saveFor',
  me: open(later.toPile).source,
  amount: 2n * ONE,
  most: ONE / 5n,
} as const;
const op = (xdr: string) => open(xdr).operations[0] as Operation.InvokeHostFunction;

/** The same call, signed for by someone else or with pieces swapped. */
function rebuilt(
  xdr: string,
  change: { swap?: [string, string]; auth?: string; fee?: string; ends?: number } = {},
): string {
  const [from, to] = change.swap ?? ['', ''];
  const swapped = (value: unknown): never =>
    JSON.parse(from ? JSON.stringify(value).replaceAll(from, to) : JSON.stringify(value)) as never;
  const { source, fee } = open(xdr);
  return new TransactionBuilder(new Account(from === source ? to : source, '1'), {
    fee: change.fee ?? fee,
    networkPassphrase: NETWORK.passphrase,
    timebounds: { minTime: 0, maxTime: change.ends ?? 1_900_000_000 },
  })
    .addOperation(
      Operation.invokeHostFunction({
        func: HostFunction.fromJson(swapped(op(xdr).func)),
        auth: (op(change.auth ?? xdr).auth ?? []).map((entry) =>
          SorobanAuthorizationEntry.fromJson(swapped(entry)),
        ),
      }),
    )
    .build()
    .toXDR();
}

describe('what the savings library may have signed', () => {
  it.each<[string, string, AllowedSaving]>([
    ['a new goal', goal.newGoal, newGoal],
    ['a deposit', goal.addTo, addTo],
    ['taking it back', goal.takeBack, takeBack],
    ['starting to save with payments', rule.startRule, startRule],
    ['changing that', rule.changeRule, changeRule],
    ['a payment that saves into the pile', rule.payToPile, pay],
    ['a payment that saves into a goal', rule.payToGoal, pay],
    ['saving for a payment that already left', later.toPile, saveFor],
    ['the same into a goal', later.toGoal, saveFor],
    ['taking from the pile', rule.openPile, openPile],
    ['stopping', rule.endRule, endRule],
  ])('lets %s through when it was agreed to', (_name, xdr, allowed) => {
    checkSaving(xdr, allowed);
    checkSaving(rebuilt(xdr), allowed);
  });

  it.each<[string, string, AllowedSaving]>([
    ['a goal for more', goal.newGoal, { ...newGoal, target: 4n * ONE - 1n }],
    ['a goal for another day', goal.newGoal, { ...newGoal, deadline: goal.deadline + 1 }],
    ['a goal that is shut when it should not be', goal.newGoal, { ...newGoal, shut: false }],
    ['a goal with another schedule', goal.newGoal, { ...newGoal, cadence: 86_400 }],
    ['a deposit of another amount', goal.addTo, { ...addTo, amount: 3n * ONE + 1n }],
    ['a deposit into another goal', goal.addTo, { ...addTo, goalId: 7n }],
    ['a deposit when taking back was asked for', goal.addTo, takeBack],
    ['closing another goal', goal.takeBack, { ...takeBack, goalId: 7n }],
    [
      'another percentage',
      rule.startRule,
      { ...startRule, rule: { ...settings, percentBps: 900 } },
    ],
    ['another rounding', rule.startRule, { ...startRule, rule: { ...settings, roundUp: null } }],
    ['another day', rule.startRule, { ...startRule, rule: { ...settings, day: 3 } }],
    ['another place', rule.changeRule, { ...changeRule, rule: settings }],
    ['a payment to someone else', rule.payToPile, { ...pay, to: goal.me }],
    ['a payment of another amount', rule.payToPile, { ...pay, amount: 12_499_999n }],
    ['saving more than was shown', rule.payToPile, { ...pay, most: 8_749_999n }],
    ['saving more than was shown, into a goal', rule.payToGoal, { ...pay, most: 8_749_999n }],
    ['saving for another amount', later.toPile, { ...saveFor, amount: 2n * ONE - 1n }],
    ['saving more than was shown afterwards', later.toPile, { ...saveFor, most: ONE / 5n - 1n }],
    ['the same, into a goal', later.toGoal, { ...saveFor, most: ONE / 5n - 1n }],
    ['paying someone when only saving was agreed to', rule.payToPile, { ...pay, act: 'saveFor' }],
    ['taking out another amount', rule.openPile, { ...openPile, amount: 1n }],
    ['stopping for someone else', rule.endRule, { ...endRule, me: goal.me }],
  ])('refuses %s', (_name, xdr, allowed) => {
    expect(() => checkSaving(xdr, allowed)).toThrow(NotAllowed);
  });

  it('refuses permissions that belong to something else', () => {
    // The call is right, but the signature would also cover a bigger or different transfer.
    expect(() => checkSaving(rebuilt(goal.takeBack, { auth: goal.addTo }), takeBack)).toThrow(
      NotAllowed,
    );
    const into = rebuilt(rule.payToPile, { swap: [SPEND_SAVE, GOALS] });
    expect(() => checkSaving(into, pay)).toThrow('wrong contract');
    const more = op(goal.addTo).auth!.map((entry) =>
      SorobanAuthorizationEntry.fromJson(
        JSON.parse(JSON.stringify(entry).replaceAll('30000000', '90000000')) as never,
      ),
    );
    const sneaky = new TransactionBuilder(new Account(goal.me, '1'), {
      fee: '100',
      networkPassphrase: NETWORK.passphrase,
      timebounds: { minTime: 0, maxTime: 1_900_000_000 },
    })
      .addOperation(Operation.invokeHostFunction({ func: op(goal.addTo).func, auth: more }))
      .build()
      .toXDR();
    expect(() => checkSaving(sneaky, addTo)).toThrow('permits another transfer');
  });

  it('refuses to pay anyone while saving for a payment that already left', () => {
    // The right call, with a permission that would also move money to a stranger.
    const sneaky = rebuilt(later.toPile, { auth: rule.payToPile });
    expect(() => checkSaving(sneaky, saveFor)).toThrow(NotAllowed);
    const away = op(later.toPile)
      .auth!.map((entry) => JSON.stringify(entry))
      .join('');
    expect(away).toContain(SPEND_SAVE);
    const astray = JSON.parse(
      JSON.stringify(op(later.toPile).auth![0]).replace(
        new RegExp(`("address":")${SPEND_SAVE}(?="},{"i128")`),
        `$1${rule.to}`,
      ),
    ) as never;
    const tx = new TransactionBuilder(new Account(saveFor.me, '1'), {
      fee: '100',
      networkPassphrase: NETWORK.passphrase,
      timebounds: { minTime: 0, maxTime: 1_900_000_000 },
    })
      .addOperation(
        Operation.invokeHostFunction({
          func: op(later.toPile).func,
          auth: [SorobanAuthorizationEntry.fromJson(astray)],
        }),
      )
      .build()
      .toXDR();
    expect(() => checkSaving(tx, saveFor)).toThrow('permits another transfer');
  });

  it('refuses a high fee, and one that never ends', () => {
    expect(() => checkSaving(rebuilt(goal.addTo, { fee: '5000001' }), addTo)).toThrow(
      'fee too high',
    );
    checkSaving(rebuilt(goal.newGoal, { fee: '10000000' }), newGoal);
    expect(() => checkSaving(rebuilt(goal.addTo, { ends: 0 }), addTo)).toThrow('never expires');
  });
});

const DAY = 86_400_000;
const aGoal = (id: bigint, change: Partial<Goal> = {}): Goal => ({
  id,
  target: 10n * ONE,
  saved: 0n,
  by: Date.now() + 30 * DAY,
  shut: false,
  ...change,
});
/** The same goal, the way the library tells it. */
const told = ({ id, target, saved, by, shut }: Goal) => ({
  id,
  target,
  principal: saved,
  deadline: new Date(by),
  rule: shut ? { kind: 'lock' } : { kind: 'penalty', bps: 0 },
});

const state = (address: string, usdc = 50n * ONE): AccountState => ({
  address,
  sequence: '7',
  reserveEntries: 1,
  memoRequired: false,
  holdings: [
    { asset: XLM, balance: 100n * ONE, locked: 0n, room: null, authorized: true },
    { asset: USDC, balance: usdc, locked: 0n, room: 1000n * ONE, authorized: true },
  ],
});

class LibraryError extends Error {
  constructor(
    readonly code: string,
    readonly errorName = '',
    options?: ErrorOptions,
  ) {
    super(code, options);
  }
}

/** A wallet with savings, where the library and the ledger do as they are told. */
async function saver(
  ask: (sign: Sign, xdr: string) => Promise<unknown>,
  change: Partial<Horizon> = {},
) {
  const horizon: Horizon = {
    account: (address) => Promise.resolve(state(address)),
    crates: () => Promise.resolve([]),
    crate: () => Promise.resolve(null),
    history: () => Promise.resolve([]),
    now: () => Promise.resolve({ time: 1_800_000_000_000 }),
    fee: () => Promise.resolve(1000n),
    token: () => Promise.resolve(null),
    submit: () => Promise.resolve({ state: 'unknown' }),
    outcome: () => Promise.resolve('missing'),
    askFaucet: () => Promise.resolve(),
    ...change,
  };
  const disk = memoryDisk();
  const wallet: Wallet = await makeWallet({ disk, phrase: newPhrase(), horizon });
  const me = wallet.view.book!.mainAddress;
  const mine = aGoal(BigInt(goal.goalId), { saved: ONE });
  const sign = { real: null as Sign | null };
  // The library passes an error from the signer on, wrapped in one of its own.
  const asked = (xdr: string) =>
    ask(
      (text) =>
        sign.real!(text).catch((cause: unknown) => {
          throw new LibraryError('SIGNER_REFUSED', '', { cause });
        }),
      xdr,
    ).then((result) => ({ hash: '', ledger: 1, result }));
  const kit = {
    goals: {
      userGoals: () => Promise.resolve([told(mine)]),
      deposit: () => asked(rebuilt(goal.addTo, { swap: [goal.me, me] })),
    },
    rule: {
      enrollment: () => Promise.reject(new LibraryError('CONTRACT_ERROR', 'EnrollmentNotFound')),
      saveForSpend: () => asked(rebuilt(later.toPile, { swap: [saveFor.me, me] })),
    },
  } as unknown as Kit;
  const savings = new Savings(wallet, () =>
    Promise.resolve({ openKit: (_address, real) => ((sign.real = real), kit) }),
  );
  await savings.refresh();
  return { wallet, savings, mine, disk, sign };
}

describe('putting money aside', () => {
  it('keeps the signed transaction before the library gets it, and lets go once it is done', async () => {
    const seen: (string | undefined)[] = [];
    const { wallet, savings, mine } = await saver(async (sign, xdr) => {
      const { signedTxXdr } = await sign(xdr);
      seen.push(wallet.view.book!.outbox?.xdr, signedTxXdr);
    });
    expect(savings.view).toMatchObject({ goals: [mine], rule: null, offline: false });
    expect(wallet.view.book!.saves).toBe(true);
    expect(await savings.addTo(pin, mine, 3n * ONE)).toEqual({ state: 'done' });
    expect(seen[0]).toBeTruthy();
    expect(seen[0]).toBe(seen[1]);
    expect(open(seen[0]!).signatures).toHaveLength(1);
    expect(wallet.view.book!.outbox).toBeNull();
  });

  it('says it is done once it knows what the ledger has now', async () => {
    const all = await saver(async (sign, xdr) => {
      await sign(xdr);
      all.mine.saved = 4n * ONE;
    });
    await all.savings.addTo(pin, all.mine, 3n * ONE);
    expect(all.savings.view.goals![0]!.saved).toBe(4n * ONE);
  });

  it('does not keep anyone waiting for that, and a payment not at all', async () => {
    const all = await saver((sign, xdr) => sign(xdr));
    all.savings.refresh = () => new Promise(() => undefined);
    const from = Date.now();
    const wish = { amount: saveFor.amount, aside: saveFor.most };
    expect(await all.savings.addTo(pin, all.mine, 3n * ONE)).toEqual({ state: 'done' });
    expect(Date.now() - from).toBeLessThan(12_000);
    const paid = Date.now();
    expect(await all.wallet.signWithMain(pin, (key) => all.savings.saveFor(key, wish))).toBe(
      'done',
    );
    expect(Date.now() - paid).toBeLessThan(4000);
  }, 20_000);

  it('signs nothing the user did not agree to, and nothing twice', async () => {
    const more = await saver((sign, xdr) => sign(xdr));
    await expect(more.savings.addTo(pin, more.mine, 2n * ONE)).rejects.toThrow(NotAllowed);
    expect(more.wallet.view.book!.outbox).toBeNull();

    const twice = await saver(async (sign, xdr) => {
      await sign(xdr);
      await expect(sign(xdr)).rejects.toThrow();
    });
    expect(await twice.savings.addTo(pin, twice.mine, 3n * ONE)).toEqual({ state: 'done' });
    await expect(twice.sign.real!('anything')).rejects.toThrow('nothing was asked for');
  });

  it('says what went wrong in its own words', async () => {
    const fine = await saver((sign, xdr) => sign(xdr));
    await expect(fine.savings.addTo({ pin: '999111' }, fine.mine, 3n * ONE)).rejects.toThrow(
      WrongPin,
    );
    for (const [error, problem] of [
      [new LibraryError('NETWORK'), 'offline'],
      [new LibraryError('CONTRACT_ERROR', 'DeadlinePassed'), 'savingTooLate'],
      [new LibraryError('TOKEN_ERROR', 'Balance'), 'notEnough'],
    ] as const) {
      const { savings, mine, wallet } = await saver(() => Promise.reject(error));
      await expect(savings.addTo(pin, mine, 3n * ONE)).rejects.toMatchObject({ problem });
      expect(wallet.view.book!.outbox).toBeNull();
    }
  });

  it('stops before asking for anything that can not work', async () => {
    const never = () => Promise.reject(new Error('should not be asked'));
    const { savings, mine } = await saver(never);
    await expect(savings.addTo(pin, mine, 10n * ONE)).rejects.toMatchObject({
      problem: 'savingTooMuch',
    });
    await expect(savings.addTo(pin, { ...mine, by: 1 }, ONE)).rejects.toMatchObject({
      problem: 'savingTooLate',
    });
    await expect(savings.takeBack(pin, { ...mine, shut: true })).rejects.toMatchObject({
      problem: 'savingShut',
    });
    const soon = { name: '', target: ONE, by: Date.now() + DAY, shut: false };
    await expect(savings.startGoal(pin, soon)).rejects.toMatchObject({ problem: 'savingTooSoon' });
    for (const [name, problem] of [
      ['<b>', 'nameBad'],
      ['My USDC', 'goodsNameTells'],
    ])
      await expect(
        savings.startGoal(pin, { ...soon, name: name!, by: Date.now() + 9 * DAY }),
      ).rejects.toMatchObject({ problem });

    const poor = await saver(never, {
      account: (address) => Promise.resolve(state(address, 2n * ONE)),
    });
    await expect(poor.savings.addTo(pin, poor.mine, 3n * ONE)).rejects.toMatchObject({
      problem: 'notEnough',
    });
  });

  it('asks the ledger when nobody knows, and never sends a second one meanwhile', async () => {
    const lost = async (sign: Sign, xdr: string) => {
      await sign(xdr);
      throw new LibraryError('PENDING');
    };
    const went = await saver(lost, { outcome: () => Promise.resolve('done') });
    expect(await went.savings.addTo(pin, went.mine, 3n * ONE)).toEqual({ state: 'done' });
    expect(went.wallet.view.book!.outbox).toBeNull();

    // The page closes right after signing. The next one finds it and will not start another.
    const { savings, mine, disk } = await saver(async (sign, xdr) => {
      await sign(xdr);
      return new Promise(() => undefined);
    });
    void savings.addTo(pin, mine, 3n * ONE);
    await expect
      .poll(() => disk.vault && savings['wallet'].view.book!.outbox, { timeout: 20_000 })
      .toBeTruthy();
    const reopened = await makeWallet({ disk, horizon: savings['wallet'].tools.horizon });
    await reopened.unlock(pin);
    expect(reopened.view.book!.outbox?.kind).toBe('savings');
    await expect(new Savings(reopened).addTo(pin, mine, 3n * ONE)).rejects.toMatchObject({
      problem: 'busy',
    });
  });

  it('takes a failure from the library as final', async () => {
    const { wallet, savings, mine } = await saver(async (sign, xdr) => {
      await sign(xdr);
      throw new LibraryError('TRANSACTION_FAILED');
    });
    expect(await savings.addTo(pin, mine, 3n * ONE)).toMatchObject({ state: 'failed' });
    expect(wallet.view.book!.outbox).toBeNull();
  });

  describe('for a payment that already left', () => {
    const wish = { amount: saveFor.amount, aside: saveFor.most };
    /** What the wallet does while its key is still open for the payment. */
    const after = ({ wallet, savings }: Awaited<ReturnType<typeof saver>>) =>
      wallet.signWithMain(pin, (key) => savings.saveFor(key, wish));

    it('signs with the key that is open and asks for no code', async () => {
      const signed: string[] = [];
      const all = await saver(async (sign, xdr) => signed.push((await sign(xdr)).signedTxXdr));
      expect(await after(all)).toBe('done');
      expect(signed).toHaveLength(1);
      const [signature] = open(signed[0]!).signatures;
      const me = Keypair.fromPublicKey(all.wallet.view.book!.mainAddress);
      expect(me.verify(open(signed[0]!).hash(), signature!.signature)).toBe(true);
      expect(all.wallet.view.book!.outbox).toBeNull();
    });

    it('tries again when it is certain that nothing was put aside', async () => {
      let tries = 0;
      const all = await saver(async (sign, xdr) => {
        tries++;
        if (tries === 1) throw new LibraryError('NETWORK');
        await sign(xdr);
        if (tries === 2) throw new LibraryError('TRANSACTION_FAILED');
      });
      expect(await after(all)).toBe('done');
      expect(tries).toBe(3);
    }, 20_000);

    it('gives up quietly, and never throws at a payment that is fine', async () => {
      let tries = 0;
      const all = await saver(() => {
        tries++;
        return Promise.reject(new LibraryError('CONTRACT_ERROR', 'DeadlinePassed'));
      });
      expect(await after(all)).toBe('missed');
      expect(tries).toBe(3);
      expect(all.wallet.view.book!.outbox).toBeNull();
    }, 20_000);

    it('is never sent twice when nobody knows how it went', async () => {
      let tries = 0;
      const all = await saver(async (sign, xdr) => {
        tries++;
        await sign(xdr);
        throw new LibraryError('PENDING');
      });
      all.wallet.resume = () => Promise.resolve({ state: 'waiting' });
      expect(await after(all)).toBe('waiting');
      expect(tries).toBe(1);
      expect(all.wallet.view.book!.outbox?.kind).toBe('savings');
    });
  });

  it('forgets everything when the wallet locks, late answers included', async () => {
    const { wallet, savings } = await saver(() => Promise.resolve());
    expect(savings.view.goals).toHaveLength(1);
    const late = savings.refresh();
    wallet.lock();
    await late;
    expect(savings.view).toEqual({ goals: null, rule: null, readAt: null, offline: false });
  });

  it('says it is offline and keeps what it knew', async () => {
    const { savings, mine } = await saver(() => Promise.resolve());
    savings['wallet'].tools.horizon.account = () => Promise.reject(new Unreachable());
    await expect(savings.addTo(pin, mine, ONE)).rejects.toThrow(Unreachable);
    expect(savings.view.goals).toEqual([mine]);
  });
});

describe('goals', () => {
  it('get a number that stays the same and is never shared', () => {
    const ids = [5n, 95n, 185n, 89n, 179n, 18_446_744_073_709_551_615n];
    const numbers = goalNumbers(ids.map((id) => ({ id })));
    expect(new Set(numbers.values()).size).toBe(ids.length);
    expect(goalNumbers(ids.toReversed().map((id) => ({ id })))).toEqual(numbers);
    for (const number of numbers.values()) expect(number).toBeGreaterThan(9);
    expect(Math.max(...numbers.values())).toBeLessThan(100);
  });

  it('open when they are full, when their day has come, or when they were never shut', () => {
    const now = Date.now();
    const shut = aGoal(1n, { shut: true });
    expect(canTake(shut, now)).toBe(false);
    expect(canTake({ ...shut, saved: shut.target }, now)).toBe(true);
    expect(canTake(shut, shut.by)).toBe(false);
    expect(canTake(shut, shut.by + 1)).toBe(true);
    expect(canTake(aGoal(1n), now)).toBe(true);
  });

  it('need more than a day', () => {
    expect(farEnough(DAY, 0)).toBe(false);
    expect(farEnough(DAY + 15 * 60_000, 0)).toBe(true);
    expect(farEnough(Number.NaN, 0)).toBe(false);
  });
});

describe('savings in the history', () => {
  const move = (from: string, to: string, amount: string) => ({
    asset_type: 'credit_alphanum4',
    asset_code: 'USDC',
    asset_issuer: USDC.issuer,
    type: 'transfer',
    from,
    to,
    amount,
  });
  const read = (me: string, ...changes: object[]) =>
    readEntry(
      {
        id: '1',
        transaction_hash: 'h',
        created_at: '2026-12-28T00:00:00Z',
        type: 'invoke_host_function',
        asset_balance_changes: changes,
      },
      me,
      POOL,
    );
  const [me, shop] = [goal.me, other];

  it('shows the person who was paid, even when more was put aside than paid', () => {
    const both = [move(me, GOALS, '0.8750000'), move(me, shop, '0.1000000')];
    const expected = { kind: 'sent', other: shop, amount: ONE / 10n, aside: 8_750_000n };
    expect(read(me, ...both)).toMatchObject(expected);
    expect(read(me, ...both.toReversed())).toMatchObject(expected);
    const got = read(shop, ...both)!;
    expect(got).toMatchObject({ kind: 'received', other: me, amount: ONE / 10n });
    expect(got.aside).toBeUndefined();
  });

  it('never makes a contract look like a person', () => {
    for (const contract of [GOALS, SPEND_SAVE]) {
      expect(read(me, move(me, contract, '3'))).toMatchObject({ kind: 'putAside', other: null });
      expect(read(me, move(contract, me, '3'))).toMatchObject({ kind: 'tookBack', other: null });
    }
  });
});
