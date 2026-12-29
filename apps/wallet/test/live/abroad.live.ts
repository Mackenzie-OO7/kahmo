import { Account, Operation, TransactionBuilder } from '@stellar/stellar-sdk/base';
import { describe, it, type ExpectStatic } from 'vitest';
import { abroadId, CHAINS, withChecksum } from '../../src/abroad/chains.ts';
import { GOES_ABROAD } from '../../src/abroad/contracts.ts';
import { checkTrips, planAbroad, sendAbroad } from '../../src/abroad/send.ts';
import { newPhrase } from '../../src/keys/derive.ts';
import { ONE } from '../../src/lib/money.ts';
import { Savings } from '../../src/savings/savings.ts';
import type { Wallet } from '../../src/state/wallet.ts';
import type { Outgoing } from '../../src/stellar/outbox.ts';
import { createHorizon } from '../../src/stellar/horizon.ts';
import { NETWORK, XLM } from '../../src/stellar/network.ts';
import { holdingOf, toSdk } from '../../src/stellar/payment.ts';
import { makeWallet, memoryDisk, PIN } from '../helpers.ts';

const pin = { pin: PIN };
const done = { state: 'done' };
const held = (wallet: Wallet) => holdingOf(wallet.view.account!, GOES_ABROAD)?.balance;
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** A new wallet with test money, and USDC bought on Stellar's own exchange. */
async function sender(expect: ExpectStatic, usdc: string, disk = memoryDisk()): Promise<Wallet> {
  const wallet = await makeWallet({ disk, phrase: newPhrase() });
  await wallet.fund();
  expect(await wallet.addShelf(pin, GOES_ABROAD)).toEqual(done);
  const me = wallet.view.book!.mainAddress;
  const { sequence } = (await wallet.tools.horizon.account(me))!;
  const tx = new TransactionBuilder(new Account(me, sequence), {
    fee: '10000',
    networkPassphrase: NETWORK.passphrase,
  })
    .addOperation(
      Operation.pathPaymentStrictReceive({
        sendAsset: toSdk(XLM),
        sendMax: '3000',
        destination: me,
        destAsset: toSdk(GOES_ABROAD),
        destAmount: usdc,
        path: [],
      }),
    )
    .setTimeout(120)
    .build();
  await wallet.signWithMain(pin, (key) => tx.sign(key));
  expect(await wallet.tools.horizon.submit(tx.toXDR())).toEqual(done);
  await wallet.refresh();
  return wallet;
}

/** A new address on another chain, saved and checked like a person would. Nobody has its key. */
async function receiver(wallet: Wallet, domain: number) {
  const bytes = crypto.getRandomValues(new Uint8Array(20));
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
  const address = withChecksum(`0x${hex}`);
  const id = abroadId({ chain: CHAINS.find((chain) => chain.domain === domain)!, address });
  await wallet.savePerson(id);
  await wallet.markChecked(id);
  return { id, address };
}

/** What an address on another chain holds, read from that chain and not from Circle. */
async function arrived(rpc: string, usdc: string, address: string): Promise<bigint> {
  const data = `0x70a08231${address.slice(2).toLowerCase().padStart(64, '0')}`;
  const params = [{ to: usdc, data }, 'latest'];
  const body = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_call', params });
  const headers = { 'content-type': 'application/json' };
  const answer = await fetch(rpc, { method: 'POST', headers, body });
  return BigInt(((await answer.json()) as { result: string }).result);
}

const until = async (check: () => Promise<boolean>) => {
  for (let i = 0; i < 60; i++) {
    if (await check()) return true;
    await wait(3000);
  }
  return false;
};

/** The USDC addresses are from developers.circle.com/stablecoins/usdc-contract-addresses. */
const OTHERS = [
  {
    name: 'Ethereum Sepolia',
    domain: 0,
    rpc: 'https://ethereum-sepolia-rpc.publicnode.com',
    usdc: '0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238',
  },
  {
    name: 'Arbitrum Sepolia',
    domain: 3,
    rpc: 'https://sepolia-rollup.arbitrum.io/rpc',
    usdc: '0x75faf114eafb1BDbe2F0316DF893fd58CE46AA4d',
  },
  {
    name: 'Polygon Amoy',
    domain: 7,
    rpc: 'https://polygon-amoy-bor-rpc.publicnode.com',
    usdc: '0x41E94Eb019C0762f9Bfcf9Fb1E58725BfB0e7582',
  },
  {
    name: 'Avalanche Fuji',
    domain: 1,
    rpc: 'https://api.avax-test.network/ext/bc/C/rpc',
    usdc: '0x5425890298aed601595a70AB815c96711a31Bc65',
  },
  {
    name: 'Arc Testnet',
    domain: 26,
    rpc: 'https://rpc.testnet.arc.io',
    usdc: '0x3600000000000000000000000000000000000000',
  },
];

/** Real USDC from Stellar's testnet to other testnets, with throwaway wallets. */
describe('sending abroad on testnet', () => {
  it.concurrent(
    'puts something aside after it left, into the pile and into a goal',
    async ({ expect, annotate }) => {
      const wallet = await sender(expect, '8');
      const { id } = await receiver(wallet, 6);
      const savings = new Savings(wallet);
      await savings.refresh();
      const rule = { percentBps: 1000, roundUp: null, goalId: null, day: 5 };
      expect(await savings.setRule(pin, rule)).toEqual(done);
      const signed: Outgoing[] = [];
      const keep = wallet.keepSigned.bind(wallet);
      wallet.keepSigned = (item) => {
        signed.push(item);
        return keep(item);
      };
      const amount = 2n * ONE;
      const send = async () => {
        await Promise.all([wallet.refresh(), savings.refresh()]);
        const before = held(wallet)!;
        const shipping = await planAbroad(wallet, id, amount);
        const aside = await savings.aside(amount, shipping);
        expect(aside).toBe(ONE / 5n);
        const went: string[] = [];
        const trip = { to: id, amount, shipping };
        const settled = await sendAbroad(wallet, pin, trip, undefined, async (key) => {
          went.push(await savings.saveFor(key, { amount, aside }));
        });
        expect([settled, went]).toEqual([done, ['done']]);
        await Promise.all([wallet.refresh(), savings.refresh()]);
        expect(held(wallet)).toBe(before - amount - shipping - aside);
        expect(wallet.view.history.slice(0, 2)).toMatchObject([
          { kind: 'putAside', amount: aside },
          { abroad: true, amount: amount + shipping },
        ]);
      };
      await send();
      expect(savings.view.rule!.pile).toBe(ONE / 5n);

      const by = Date.now() + 5 * 86_400_000;
      const wish = { name: '', target: 5n * ONE, by, shut: false };
      expect(await savings.startGoal(pin, wish)).toEqual(done);
      await savings.refresh();
      const goalId = savings.view.goals![0]!.id;
      expect(await savings.setRule(pin, { ...rule, goalId })).toEqual(done);
      await send();
      expect(savings.view.goals![0]).toMatchObject({ id: goalId, saved: ONE / 5n });
      for (const { hash, xdr } of signed.filter(({ kind }) => kind === 'savings'))
        await annotate(`${hash} ${xdr}`);
    },
    420_000,
  );

  it.concurrent(
    'gets exactly what was typed to someone on Base',
    async ({ expect }) => {
      const wallet = await sender(expect, '5');
      const { id, address } = await receiver(wallet, 6);
      const amount = 1_234_560n * 10n;
      const shipping = await planAbroad(wallet, id, amount);
      expect(await sendAbroad(wallet, pin, { to: id, amount, shipping })).toEqual(done);
      await wallet.refresh();
      expect(held(wallet)).toBe(5n * ONE - amount - shipping);
      expect(wallet.view.history[0]).toMatchObject({
        abroad: true,
        amount: amount + shipping,
        hash: wallet.view.book!.trips![0]!.hash,
      });
      const there = await until(async () => {
        await checkTrips(wallet);
        return wallet.view.book!.trips![0]!.there;
      });
      expect(there).toBe(true);
      const usdc = '0x036CbD53842c5426634e7929541eC2318f3dCF7e';
      expect(await arrived('https://sepolia.base.org', usdc, address)).toBe(amount / 10n);
    },
    300_000,
  );

  it.concurrent.for(OTHERS)(
    'gets to someone on $name',
    { timeout: 420_000 },
    async (one, { expect, annotate }) => {
      const wallet = await sender(expect, '5');
      const { id, address } = await receiver(wallet, one.domain);
      const shipping = await planAbroad(wallet, id, ONE);
      expect(await sendAbroad(wallet, pin, { to: id, amount: ONE, shipping })).toEqual(done);
      const { hash } = wallet.view.book!.trips![0]!;
      const there = await until(async () => {
        await checkTrips(wallet);
        return wallet.view.book!.trips![0]!.there;
      });
      expect(there, hash).toBe(true);
      const held = await arrived(one.rpc, one.usdc, address);
      await annotate(`${hash} fee ${shipping} arrived ${held}`);
      expect(held).toBeGreaterThanOrEqual(ONE / 10n);
    },
  );

  it.concurrent(
    'finds out later what happened when every answer got lost',
    async ({ expect }) => {
      const disk = memoryDisk();
      const wallet = await sender(expect, '5', disk);
      const { id } = await receiver(wallet, 2);
      const shipping = await planAbroad(wallet, id, ONE);
      const real = createHorizon();
      let sent = 0;
      // The second transaction gets to Stellar, but this page never hears back.
      wallet.tools.horizon.submit = async (xdr) => {
        const result = await real.submit(xdr);
        return ++sent === 2 ? new Promise(() => undefined) : result;
      };
      void sendAbroad(wallet, pin, { to: id, amount: ONE, shipping });
      expect(await until(() => Promise.resolve(sent === 2))).toBe(true);
      const reopened = await makeWallet({ disk });
      await reopened.unlock(pin);
      expect(reopened.view.book!.outbox).toMatchObject({ kind: 'abroad', toAddress: id });
      expect(await reopened.resume()).toEqual(done);
      expect(reopened.view.book!.outbox).toBeNull();
      const there = await until(async () => {
        await checkTrips(reopened);
        return reopened.view.book!.trips![0]!.there;
      });
      expect(there).toBe(true);
      await reopened.refresh();
      expect(held(reopened)).toBe(5n * ONE - ONE - shipping);
    },
    300_000,
  );
});
