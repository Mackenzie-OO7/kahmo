import { Keypair, type Operation } from '@stellar/stellar-sdk/base';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  fromDecimal,
  MAX_AMOUNT,
  ONE,
  parseAmount,
  showAmount,
  toDecimal,
} from '../src/lib/money.ts';
import { parseAddress } from '../src/stellar/address.ts';
import { imitates, KNOWN, knownFor, realName, XLM, type Asset } from '../src/stellar/network.ts';
import {
  buildPayment,
  buildShelf,
  paymentProblem,
  spendable,
  type AccountState,
  type PaymentPlan,
} from '../src/stellar/payment.ts';

const key = () => Keypair.random().publicKey();
const USDC = KNOWN.find((known) => known.name === 'USDC')!.asset;
const FAKE: Asset = { code: 'USDC', issuer: key() };

const account = (change: Partial<AccountState> = {}): AccountState => ({
  address: key(),
  sequence: '100',
  reserveEntries: 1,
  memoRequired: false,
  holdings: [
    { asset: XLM, balance: 10n * ONE, locked: 0n, room: null, authorized: true },
    { asset: USDC, balance: 20n * ONE, locked: 0n, room: 80n * ONE, authorized: true },
  ],
  ...change,
});

const plan = (change: Partial<PaymentPlan> = {}): PaymentPlan => {
  const to = change.to === undefined ? account() : change.to;
  const base = { from: account(), to, toAddress: to?.address ?? key(), memo: '' };
  return { ...base, asset: XLM, amount: ONE, fee: 100n, ...change, to };
};

describe('amounts', () => {
  it.each([
    ['1', 10_000_000n],
    [' 1,234.5 ', 12_345_000_000n],
    ['.5', 5_000_000n],
    ['5.', 50_000_000n],
    ['0.0000001', 1n],
    ['922337203685.4775807', MAX_AMOUNT],
  ])('reads %s', (text, value) => expect(parseAmount(text)).toEqual({ ok: true, value }));

  it.each([
    ['', 'empty'],
    ['.', 'format'],
    ['1,5', 'format'],
    ['1.000,50', 'format'],
    ['-1', 'format'],
    ['1e5', 'format'],
    ['0x10', 'format'],
    ['١٢', 'format'],
    ['1.23456789', 'decimals'],
    ['0', 'zero'],
    ['0.0000000', 'zero'],
    ['922337203685.4775808', 'large'],
    ['9'.repeat(400), 'large'],
  ])('refuses %s', (text, problem) => expect(parseAmount(text)).toEqual({ ok: false, problem }));

  it('never loses or adds a stroop', async () => {
    await fc.assert(
      fc.property(fc.bigInt({ min: 1n, max: MAX_AMOUNT }), (value) => {
        expect(fromDecimal(toDecimal(value))).toBe(value);
        expect(parseAmount(showAmount(value))).toEqual({ ok: true, value });
      }),
    );
  });
});

describe('addresses', () => {
  it('accepts a normal address, even with spaces and lower case', () => {
    const address = key();
    expect(parseAddress(` ${address.toLowerCase().slice(0, 20)}\n${address.slice(20)} `)).toEqual({
      ok: true,
      address,
    });
  });

  it('names what is wrong', () => {
    const address = key();
    const typo = address.slice(0, 30) + (address[30] === 'A' ? 'B' : 'A') + address.slice(31);
    expect(parseAddress(typo)).toEqual({ ok: false, problem: 'invalid' });
    expect(parseAddress(Keypair.random().secret())).toEqual({ ok: false, problem: 'secret' });
    expect(parseAddress('CCVQ542UHTVJ7IMRH4A4X5IPPY5FTOHONQLFXBKRAOTSQBIIBW7RR3ZI')).toEqual({
      ok: false,
      problem: 'contract',
    });
    expect(parseAddress('')).toEqual({ ok: false, problem: 'empty' });
  });
});

describe('fake tokens', () => {
  it('never dresses a fake USDC as the real one', () => {
    expect(knownFor(USDC)?.goods).toBe('usdc');
    expect(knownFor(FAKE)).toBeUndefined();
    expect(imitates(FAKE)?.name).toBe('USDC');
    expect(realName(FAKE)).toMatch(/^Unverified USDC from G/);
    expect(knownFor({ code: 'XLM', issuer: key() })).toBeUndefined();
  });
});

describe('payment checks', () => {
  it('keeps the reserve, open offers and the fee out of what can be sent', () => {
    const from = account();
    expect(spendable(from, XLM, 100n)).toBe(10n * ONE - 15_000_000n - 100n);
    from.holdings[0]!.locked = 9n * ONE;
    expect(spendable(from, XLM, 100n)).toBe(0n);
    expect(spendable(from, FAKE, 100n)).toBe(0n);
  });

  const poor = account();
  poor.holdings[0]!.balance = 15_000_000n;
  const full = account();
  full.holdings[1]!.room = ONE - 1n;
  const frozen = account();
  frozen.holdings[1]!.authorized = false;
  const bare = account({ holdings: [account().holdings[0]!] });

  it.each([
    ['a good payment', plan(), null],
    ['everything that can be sent', plan({ amount: 10n * ONE - 15_000_100n }), null],
    ['one stroop too much', plan({ amount: 10n * ONE - 15_000_099n }), 'notEnough'],
    ['no money for the fee', plan({ from: poor, asset: USDC }), 'noFeeMoney'],
    ['a token you do not hold', plan({ asset: FAKE }), 'noHolding'],
    ['a frozen token', plan({ from: frozen, asset: USDC }), 'frozen'],
    ['a receiver who cannot hold it', plan({ to: bare, asset: USDC }), 'receiverCannotHold'],
    ['a receiver who is full', plan({ to: full, asset: USDC }), 'receiverFull'],
    ['a frozen receiver', plan({ to: frozen, asset: USDC }), 'receiverFrozen'],
    ['a token to a missing account', plan({ to: null, asset: USDC }), 'receiverMissing'],
    ['too little to open an account', plan({ to: null, amount: ONE - 1n }), 'openingTooSmall'],
    ['enough to open an account', plan({ to: null, amount: ONE }), null],
    ['a missing memo', plan({ to: account({ memoRequired: true }) }), 'memoNeeded'],
    ['a memo over 28 bytes', plan({ memo: 'ọ'.repeat(10) }), 'memoTooLong'],
  ])('%s', (_name, payment, problem) => expect(paymentProblem(payment)).toBe(problem));

  it('refuses paying yourself', () => {
    const from = account();
    expect(paymentProblem(plan({ from, to: from }))).toBe('self');
  });
});

describe('building', () => {
  const now = 1_800_000_000_000;

  it('puts exactly what was agreed into the transaction', async () => {
    await fc.assert(
      fc.property(fc.bigInt({ min: 1n, max: MAX_AMOUNT }), (amount) => {
        const payment = plan({ amount, asset: USDC, memo: 'rent' });
        const tx = buildPayment(payment, now);
        const [op, ...rest] = tx.operations as [Operation.Payment];
        expect(rest).toEqual([]);
        expect(fromDecimal(op.amount)).toBe(amount);
        expect(op.destination).toBe(payment.toAddress);
        expect(op.asset.getIssuer()).toBe(USDC.issuer);
        expect(tx.source).toBe(payment.from.address);
      }),
    );
  });

  it('expires after two minutes and uses the next sequence number once', () => {
    const payment = plan();
    const tx = buildPayment(payment, now);
    expect(tx.timeBounds?.maxTime).toBe('1800000120');
    expect(tx.sequence).toBe('101');
    expect(buildPayment(payment, now).sequence).toBe('101');
    expect(tx.fee).toBe('100');
  });

  it('opens a missing account, and puts up a shelf', () => {
    expect(buildPayment(plan({ to: null }), now).operations[0]!.type).toBe('createAccount');
    expect(buildShelf(account(), USDC, 'add', 100n, now).operations[0]!.type).toBe('changeTrust');
  });
});
