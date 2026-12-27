import { Keypair, TransactionBuilder } from '@stellar/stellar-sdk/base';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { newPhrase } from '../src/keys/derive.ts';
import { WrongPin } from '../src/keys/vault.ts';
import { ONE } from '../src/lib/money.ts';
import { CannotPay, TooSoon } from '../src/state/wallet.ts';
import { Unreachable, type Horizon, type SubmitResult } from '../src/stellar/horizon.ts';
import { NETWORK, XLM } from '../src/stellar/network.ts';
import type { AccountState } from '../src/stellar/payment.ts';
import { makeWallet, memoryDisk, PIN } from './helpers.ts';

const pin = { pin: PIN };
const wrong = { pin: '999111' };
const friend = Keypair.random().publicKey();

const state = (address: string): AccountState => ({
  address,
  sequence: '7',
  reserveEntries: 0,
  memoRequired: false,
  holdings: [{ asset: XLM, balance: 100n * ONE, locked: 0n, room: null, authorized: true }],
});

function fakeHorizon(change: Partial<Horizon> = {}): Horizon & { sent: string[] } {
  const sent: string[] = [];
  return {
    sent,
    account: (address) => Promise.resolve(state(address)),
    crates: () => Promise.resolve([]),
    crate: () => Promise.resolve(null),
    history: () => Promise.resolve([]),
    now: () => Promise.resolve({ time: 1_800_000_000_000 }),
    fee: () => Promise.resolve(1000n),
    token: () => Promise.resolve(null),
    submit: (xdr) => Promise.resolve<SubmitResult>((sent.push(xdr), { state: 'done' })),
    outcome: () => Promise.resolve('missing'),
    askFaucet: () => Promise.resolve(),
    ...change,
  };
}

const agreed = { toAddress: friend, asset: XLM, amount: 5n * ONE, memo: '' };
afterEach(() => vi.useRealTimers());

describe('opening and locking', () => {
  it('brings back the same accounts and codenames from the phrase alone', async () => {
    const phrase = newPhrase();
    const [a, b] = await Promise.all(
      [1, 2].map(() => makeWallet({ phrase, horizon: fakeHorizon() })),
    );
    expect(a!.view.book!.mainAddress).toBe(b!.view.book!.mainAddress);
    expect(a!.view.book!.pocketAddress).toBe(b!.view.book!.pocketAddress);
    expect(a!.view.book!.pocketAddress).not.toBe(a!.view.book!.mainAddress);
    expect(await a!.suggestName(friend)).toBe(await b!.suggestName(friend));
  });

  it('leaves nothing behind in the view when locked', async () => {
    const wallet = await makeWallet({ phrase: newPhrase(), horizon: fakeHorizon() });
    await wallet.refresh();
    wallet.lock();
    expect(wallet.view).toMatchObject({
      phase: 'locked',
      book: null,
      history: [],
      crates: [],
      strangers: {},
      realUntil: 0,
    });
    expect(wallet.view.account).toBeUndefined();
    await expect(wallet.update((book) => book)).rejects.toThrow('locked');
  });

  it('drops an answer that arrives after locking', async () => {
    let answer = (_: AccountState) => undefined as void;
    const slow = new Promise<AccountState>((resolve) => (answer = resolve));
    const wallet = await makeWallet({
      phrase: newPhrase(),
      horizon: fakeHorizon({ account: () => slow }),
    });
    const reading = wallet.refresh();
    wallet.lock();
    answer(state(friend));
    await reading;
    expect(wallet.view.account).toBeUndefined();
  });

  it('makes guessing slow, across restarts too', async () => {
    const disk = memoryDisk();
    const wallet = await makeWallet({ disk, phrase: newPhrase(), horizon: fakeHorizon() });
    wallet.lock();
    for (let i = 0; i < 5; i++) await expect(wallet.unlock(wrong)).rejects.toThrow(WrongPin);
    await expect(wallet.unlock(pin)).rejects.toThrow(TooSoon);
    const restarted = await makeWallet({ disk });
    await expect(restarted.unlock(pin)).rejects.toThrow(TooSoon);
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 31_000 });
    await restarted.unlock(pin);
    expect(disk.tries.failures).toBe(0);
  });

  it('peeks only with the right PIN, and stops when hidden', async () => {
    const wallet = await makeWallet({ phrase: newPhrase(), horizon: fakeHorizon() });
    await expect(wallet.peek(wrong, 10_000)).rejects.toThrow(WrongPin);
    expect(wallet.view.realUntil).toBe(0);
    await wallet.peek(pin, 10_000);
    expect(wallet.view.realUntil).toBeGreaterThan(Date.now());
    wallet.hide();
    expect(wallet.view.realUntil).toBe(0);
  });

  it('refuses to replace a wallet that is already there', async () => {
    const wallet = await makeWallet({ phrase: newPhrase(), horizon: fakeHorizon() });
    await expect(wallet.create(newPhrase(), PIN)).rejects.toThrow('already here');
  });

  it('keeps details saved during a PIN change', async () => {
    const disk = memoryDisk();
    const wallet = await makeWallet({ disk, phrase: newPhrase(), horizon: fakeHorizon() });
    await Promise.all([wallet.setPin(pin, 'green tractor 9'), wallet.savePerson(friend, 'Ada')]);
    const again = await makeWallet({ disk });
    await again.unlock({ pin: 'green tractor 9' });
    expect(again.nameOf(friend)).toBe('Ada');
  });
});

describe('paying', () => {
  it('sends what was agreed, once, signed by the main key', async () => {
    const horizon = fakeHorizon();
    const wallet = await makeWallet({ phrase: newPhrase(), horizon });
    await wallet.markChecked(friend);
    expect(await wallet.pay(pin, agreed)).toEqual({ state: 'done' });
    expect(horizon.sent).toHaveLength(1);
    const tx = TransactionBuilder.fromXDR(horizon.sent[0]!, NETWORK.passphrase);
    const key = Keypair.fromPublicKey(wallet.view.book!.mainAddress);
    expect(key.verify(tx.hash(), tx.signatures[0]!.signature)).toBe(true);
    expect(tx.operations).toMatchObject([
      { type: 'payment', destination: friend, amount: '5.0000000' },
    ]);
    expect(wallet.view.book!.outbox).toBeNull();
  });

  it('sends nothing with a wrong PIN, an unchecked person or an impossible payment', async () => {
    const horizon = fakeHorizon();
    const wallet = await makeWallet({ phrase: newPhrase(), horizon });
    await expect(wallet.pay(pin, agreed)).rejects.toThrow('not checked');
    await wallet.markChecked(friend);
    await expect(wallet.pay(wrong, agreed)).rejects.toThrow(WrongPin);
    await expect(wallet.pay(pin, { ...agreed, amount: 100n * ONE })).rejects.toThrow(CannotPay);
    expect(horizon.sent).toEqual([]);
  });

  it('sends nothing when the record can not be saved', async () => {
    const [disk, horizon] = [memoryDisk(), fakeHorizon()];
    const wallet = await makeWallet({ disk, phrase: newPhrase(), horizon });
    await wallet.markChecked(friend);
    disk.broken = true;
    await expect(wallet.pay(pin, agreed)).rejects.toThrow('disk full');
    expect(horizon.sent).toEqual([]);
  });

  it('finishes a payment that was cut off by closing the app', async () => {
    const disk = memoryDisk();
    const phrase = newPhrase();
    const never = fakeHorizon({ submit: () => new Promise(() => undefined) });
    const wallet = await makeWallet({ disk, phrase, horizon: never });
    await wallet.markChecked(friend);
    void wallet.pay(pin, agreed);
    await vi.waitFor(() => expect(wallet.view.book?.outbox).toBeTruthy(), 10_000);

    const horizon = fakeHorizon({
      submit: () => Promise.resolve({ state: 'refused', code: 'tx_bad_seq' }),
      outcome: () => Promise.resolve('done'),
    });
    const reopened = await makeWallet({ disk, horizon });
    await reopened.unlock(pin);
    await expect(reopened.pay(pin, agreed)).rejects.toThrow('busy');
    expect(await reopened.resume()).toEqual({ state: 'done' });
    expect(reopened.view.book!.outbox).toBeNull();
  });
});

describe('names', () => {
  const entry = (other: string, id: string) => ({
    id,
    hash: id,
    kind: 'received' as const,
    other,
    asset: XLM,
    amount: 1n,
    time: '',
    memo: '',
  });

  it('names strangers without saving them, and keeps the name when saved', async () => {
    const people = Array.from({ length: 40 }, () => Keypair.random().publicKey());
    const horizon = fakeHorizon({
      crates: () => Promise.resolve([]),
      crate: () => Promise.resolve(null),
      history: () => Promise.resolve(people.map((p, i) => entry(p, `${i}`))),
    });
    const wallet = await makeWallet({ phrase: newPhrase(), horizon });
    await wallet.refresh();
    const names = people.map((person) => wallet.nameOf(person));
    expect(new Set(names).size).toBe(40);
    expect(names.every(Boolean)).toBe(true);
    expect(wallet.view.book!.people).toEqual([]);
    await wallet.savePerson(people[0]!);
    expect(wallet.nameOf(people[0]!)).toBe(names[0]);
  });

  it('says offline and keeps the last known balance', async () => {
    let down = false;
    const horizon = fakeHorizon({
      account: (address) =>
        down ? Promise.reject(new Unreachable()) : Promise.resolve(state(address)),
    });
    const wallet = await makeWallet({ phrase: newPhrase(), horizon });
    await wallet.refresh();
    down = true;
    await wallet.refresh();
    expect(wallet.view.offline).toBe(true);
    expect(wallet.view.account?.holdings[0]?.balance).toBe(100n * ONE);
  });
});
