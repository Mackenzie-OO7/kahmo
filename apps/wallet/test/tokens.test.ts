import { Keypair, TransactionBuilder } from '@stellar/stellar-sdk/base';
import { describe, expect, it } from 'vitest';
import { newPhrase } from '../src/keys/derive.ts';
import { WrongPin } from '../src/keys/vault.ts';
import { ONE } from '../src/lib/money.ts';
import { freeSlot, goodsTaken, putDress, wornBy, type Book } from '../src/state/book.ts';
import { createHorizon, type Horizon, type TokenFacts } from '../src/stellar/horizon.ts';
import {
  assetId,
  imitates,
  KNOWN,
  NETWORK,
  parseToken,
  realName,
  XLM,
  type Asset,
} from '../src/stellar/network.ts';
import { shelfProblem, type AccountState, type Holding } from '../src/stellar/payment.ts';
import { makeWallet, memoryDisk, PIN } from './helpers.ts';

const key = () => Keypair.random().publicKey();
const pin = { pin: PIN };
const USDC = KNOWN[1]!.asset;
const token = (code: string, issuer = key()) => ({ code, issuer });
const hold = (asset: Asset, balance = 0n, more: Partial<Holding> = {}): Holding => ({
  asset,
  balance,
  locked: 0n,
  room: asset.issuer === null ? null : 1000n * ONE,
  authorized: true,
  ...more,
});
const account = (address: string, holdings: Holding[], reserveEntries = 0): AccountState => ({
  address,
  sequence: '7',
  reserveEntries,
  memoRequired: false,
  holdings,
});
const FACTS: TokenFacts = {
  site: '',
  holders: 3,
  needsApproval: false,
  canFreeze: false,
  canTakeBack: false,
  rulesFixed: false,
};

describe('reading a pasted token', () => {
  const issuer = key();
  it('takes two fields, or both at once in either common form', () => {
    const wanted = { ok: true, asset: { code: 'yUSDC', issuer } };
    expect(parseToken(' yUSDC ', ` ${issuer} `)).toEqual(wanted);
    expect(parseToken(`yUSDC:${issuer}`, '')).toEqual(wanted);
    expect(parseToken(`yUSDC-${issuer}`, '')).toEqual(wanted);
    // Some sites add the kind of token at the end.
    expect(parseToken(`yUSDC-${issuer}-1`, '')).toEqual(wanted);
  });
  it('refuses codes and issuers Stellar does not allow, and spots a secret', () => {
    for (const code of ['', 'THIRTEENCHARS', 'US DC', 'U\u200bSDC', '\u0405USD', '<b>'])
      expect(parseToken(code, issuer)).toEqual({ ok: false, at: 'code' });
    expect(parseToken('ABC', '')).toMatchObject({ at: 'issuer', problem: 'empty' });
    expect(parseToken('ABC', Keypair.random().secret())).toMatchObject({ problem: 'secret' });
    expect(parseToken('ABC', issuer.slice(1))).toMatchObject({ problem: 'invalid' });
  });
  it('knows a lookalike from the real one', () => {
    for (const code of ['USDC', 'usdc', 'U5DC', 'EURC', 'XLM', 'X1M'])
      expect(imitates(token(code)), code).toBeDefined();
    expect(imitates(USDC)).toBeUndefined();
    expect(imitates(XLM)).toBeUndefined();
    expect(imitates(token('AQUA'))).toBeUndefined();
  });
  it('never gives two unknown tokens the same real name', () => {
    const [a, b] = [token('USDC'), token('USDC')];
    expect(realName(a)).toContain('Unverified USDC');
    expect(realName(a)).not.toBe(realName(b));
  });
});

describe('looking a token up', () => {
  const asset = token('AQUA');
  const answer = (parts: { account?: object | null; assets?: object[]; status?: number }) =>
    createHorizon((url) => {
      const body = url.includes('/assets')
        ? { _embedded: { records: parts.assets ?? [] } }
        : parts.account;
      const status = parts.status ?? (body ? 200 : 404);
      return Promise.resolve(new Response(JSON.stringify(body ?? {}), { status }));
    });
  const flags = { auth_required: true, auth_revocable: true, auth_clawback_enabled: true };

  it('reads what the issuer can do and how many hold it', async () => {
    const horizon = answer({
      account: { id: asset.issuer, flags, home_domain: 'aqua.example' },
      assets: [
        { asset_code: 'AQUA', asset_issuer: key(), accounts: { authorized: 999 } },
        {
          asset_code: 'AQUA',
          asset_issuer: asset.issuer,
          accounts: { authorized: 5, authorized_to_maintain_liabilities: 1, unauthorized: 2 },
        },
      ],
    });
    expect(await horizon.token(asset)).toEqual({
      site: 'aqua.example',
      holders: 8,
      needsApproval: true,
      canFreeze: true,
      canTakeBack: true,
      rulesFixed: false,
    });
  });
  it('says when the issuer does not exist, and when nobody holds it yet', async () => {
    expect(await answer({ account: null }).token(asset)).toBeNull();
    const fresh = await answer({ account: { id: asset.issuer, flags: {} } }).token(asset);
    expect(fresh).toMatchObject({ holders: 0, site: '' });
  });
  it('does not pass on a website name that is really a message', async () => {
    for (const home_domain of ['Official Circle USDC', '<b>x</b>', 'a\u202eb.com', 7]) {
      const facts = await answer({ account: { id: asset.issuer, flags: {}, home_domain } }).token(
        asset,
      );
      expect(facts!.site).toBe('');
    }
  });
  it('trusts no answer about someone else, and no failure', async () => {
    await expect(answer({ account: { id: key(), flags } }).token(asset)).rejects.toThrow();
    await expect(answer({ account: { id: asset.issuer } }).token(asset)).rejects.toThrow();
    await expect(answer({ account: {}, status: 500 }).token(asset)).rejects.toThrow();
  });
});

describe('adding and removing on the ledger', () => {
  const [me, asset] = [key(), token('AQUA')];
  it('needs half an XLM and the fee that are really free', () => {
    const with_ = (xlm: bigint) => account(me, [hold(XLM, xlm)]);
    expect(shelfProblem(with_(ONE + ONE / 2n + 100n), asset, 'add', 100n)).toBeNull();
    expect(shelfProblem(with_(ONE + ONE / 2n + 99n), asset, 'add', 100n)).toBe('goodsRoom');
    const locked = account(me, [hold(XLM, 5n * ONE, { locked: 4n * ONE })]);
    expect(shelfProblem(locked, asset, 'add', 100n)).toBe('goodsRoom');
  });
  it('refuses its own token and one it already holds', () => {
    const state = account(me, [hold(XLM, 9n * ONE), hold(asset)], 1);
    expect(shelfProblem(state, token('MINE', me), 'add', 100n)).toBe('goodsOwn');
    expect(shelfProblem(state, asset, 'add', 100n)).toBe('goodsHeld');
  });
  it('removes only an empty token, never XLM', () => {
    const state = (balance: bigint, locked = 0n) =>
      account(me, [hold(XLM, 9n * ONE), hold(asset, balance, { locked })], 1);
    expect(shelfProblem(state(0n), asset, 'remove', 100n)).toBeNull();
    expect(shelfProblem(state(1n), asset, 'remove', 100n)).toBe('goodsNotEmpty');
    expect(shelfProblem(state(0n), XLM, 'remove', 100n)).toBe('goodsNotEmpty');
    expect(shelfProblem(state(0n), token('GONE'), 'remove', 100n)).toBe('goodsNotEmpty');
    const poor = account(me, [hold(XLM, ONE + ONE / 2n), hold(asset)], 1);
    expect(shelfProblem(poor, asset, 'remove', 100n)).toBe('noFeeMoney');
  });
});

describe('names in the book', () => {
  const empty = { people: [], tokens: [] } as unknown as Book;
  it('hands out spare goods without a repeat, far past the number of drawings', () => {
    let book = empty;
    for (let i = 0; i < 60; i++) {
      const id = assetId(token('T'));
      book = putDress(book, { id, slot: freeSlot(book, id, 5), name: null });
    }
    for (const look of ['timber', 'sea'] as const)
      expect(new Set(book.tokens!.map(({ id }) => wornBy(book, id, look)!.many)).size).toBe(60);
  });
  it('lets no token take a name that is in use, in either look, in any letters', () => {
    const id = assetId(token('A'));
    for (const name of ['logs', 'Nail', 'PEARLS', 'coral branch'])
      expect(() => putDress(empty, { id, slot: null, name }), name).toThrow('name taken');
    const book = putDress(empty, { id, slot: null, name: 'doors' });
    expect(freeSlot(book, assetId(token('B')), 0)).toBe(1);
    expect(() => putDress(book, { id: assetId(token('B')), slot: 0, name: null })).toThrow();
  });
  it('frees the usual name once a known token is renamed, and guards the way back', () => {
    const usdc = assetId(USDC);
    const other = assetId(token('B'));
    let book = putDress(empty, { id: usdc, slot: null, name: 'roof tiles' });
    book = putDress(book, { id: other, slot: null, name: 'logs' });
    expect(wornBy(book, usdc, 'sea')!.many).toBe('roof tiles');
    expect(() => putDress(book, { id: usdc, slot: null, name: null })).toThrow('name taken');
  });
  it('reads books saved before tokens could be added', () => {
    const old = { people: [] } as unknown as Book;
    expect(wornBy(old, assetId(USDC), 'timber')!.many).toBe('logs');
    expect(goodsTaken(old, 'x', ['nails'])).toBe(true);
    expect(putDress(old, { id: 'x:y', slot: 2, name: null }).tokens).toHaveLength(1);
  });
});

describe('tokens in the wallet', () => {
  const asset = token('AQUA');
  const twin = token('AQUA');
  function ledger(extra: Holding[] = [], change: Partial<Horizon> = {}) {
    const sent: string[] = [];
    const horizon: Horizon = {
      token: () => Promise.resolve(FACTS),
      account: (address) =>
        Promise.resolve(account(address, [hold(XLM, 100n * ONE), ...extra], extra.length)),
      crates: () => Promise.resolve([]),
      crate: () => Promise.resolve(null),
      history: () => Promise.resolve([]),
      now: () => Promise.resolve({ time: 1_800_000_000_000 }),
      fee: () => Promise.resolve(1000n),
      submit: (xdr) => Promise.resolve((sent.push(xdr), { state: 'done' as const })),
      outcome: () => Promise.resolve('missing'),
      askFaucet: () => Promise.resolve(),
      ...change,
    };
    return { horizon, sent };
  }

  it('adds an unknown token only after its details were on show', async () => {
    const { horizon, sent } = ledger();
    const wallet = await makeWallet({ phrase: newPhrase(), horizon });
    await expect(wallet.addShelf(pin, asset)).rejects.toThrow('not checked');
    expect(() => wallet.markCompared(asset)).toThrow('nothing was shown');
    await wallet.peek(pin, 10_000);
    wallet.markCompared(asset);
    await expect(wallet.addShelf(pin, twin)).rejects.toThrow('not checked');
    await expect(wallet.addShelf({ pin: '999111' }, asset)).rejects.toThrow(WrongPin);
    expect(sent).toEqual([]);
    expect(await wallet.addShelf(pin, asset, { typed: 'roof tiles' })).toEqual({ state: 'done' });
    const tx = TransactionBuilder.fromXDR(sent[0]!, NETWORK.passphrase);
    expect(tx.operations).toHaveLength(1);
    expect(tx.operations[0]).toMatchObject({
      type: 'changeTrust',
      line: { code: 'AQUA', issuer: asset.issuer },
    });
    expect(wornBy(wallet.view.book!, assetId(asset), 'timber')!.many).toBe('roof tiles');
  });

  it('forgets what was compared when it locks', async () => {
    const { horizon } = ledger();
    const wallet = await makeWallet({ phrase: newPhrase(), horizon });
    await wallet.peek(pin, 10_000);
    wallet.markCompared(asset);
    wallet.lock();
    await wallet.unlock(pin);
    await expect(wallet.addShelf(pin, asset)).rejects.toThrow('not checked');
  });

  it('sends nothing when the name can not be used, and keeps no name when it fails', async () => {
    const good = ledger();
    const wallet = await makeWallet({ phrase: newPhrase(), horizon: good.horizon });
    for (const [typed, problem] of [
      ['nails', 'goodsNameTaken'],
      ['000 beams', 'goodsNameBad'],
      ['my U.S.D.C', 'goodsNameTells'],
    ] as const)
      await expect(wallet.addShelf(pin, USDC, { typed })).rejects.toMatchObject({ problem });
    expect(good.sent).toEqual([]);

    const bad = ledger([], {
      submit: () => Promise.resolve({ state: 'refused', code: 'op_low_reserve' }),
    });
    const other = await makeWallet({ phrase: newPhrase(), horizon: bad.horizon });
    expect((await other.addShelf(pin, USDC, { typed: 'roof tiles' })).state).toBe('failed');
    expect(wornBy(other.view.book!, assetId(USDC), 'timber')!.many).toBe('logs');
  });

  it('tells two tokens with the same code apart, after a restart and from the phrase alone', async () => {
    const phrase = newPhrase();
    const disk = memoryDisk();
    const held = [hold(asset, ONE), hold(twin, ONE)];
    const names = async (wallet: Awaited<ReturnType<typeof makeWallet>>) => {
      await wallet.refresh();
      return [asset, twin].map((one) => wornBy(wallet.view.book!, assetId(one), 'timber')!.many);
    };
    const first = await names(await makeWallet({ phrase, disk, horizon: ledger(held).horizon }));
    expect(new Set(first).size).toBe(2);
    const again = await makeWallet({ disk, horizon: ledger([]).horizon });
    await again.unlock(pin);
    expect(await names(again)).toEqual(first);
    const restored = await makeWallet({ phrase, horizon: ledger([...held].reverse()).horizon });
    expect(await names(restored)).toEqual(first);
  });

  it('removes an empty token with a limit of zero, and refuses one that is not empty', async () => {
    const { horizon, sent } = ledger([hold(asset, 0n), hold(twin, ONE)]);
    const wallet = await makeWallet({ phrase: newPhrase(), horizon });
    await expect(wallet.removeShelf(pin, twin)).rejects.toMatchObject({ problem: 'goodsNotEmpty' });
    expect(sent).toEqual([]);
    expect(await wallet.removeShelf(pin, asset)).toEqual({ state: 'done' });
    const tx = TransactionBuilder.fromXDR(sent[0]!, NETWORK.passphrase);
    expect(tx.operations[0]).toMatchObject({ type: 'changeTrust', limit: '0.0000000' });
  });
});
