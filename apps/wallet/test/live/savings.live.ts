import { Account, Operation, TransactionBuilder } from '@stellar/stellar-sdk/base';
import { describe, expect, it } from 'vitest';
import { newPhrase } from '../../src/keys/derive.ts';
import { ONE } from '../../src/lib/money.ts';
import { USDC } from '../../src/savings/contracts.ts';
import { endOfDay, Savings } from '../../src/savings/savings.ts';
import type { Wallet } from '../../src/state/wallet.ts';
import { NETWORK, XLM } from '../../src/stellar/network.ts';
import { holdingOf, toSdk } from '../../src/stellar/payment.ts';
import { makeWallet, memoryDisk, PIN } from '../helpers.ts';

const pin = { pin: PIN };
const done = { state: 'done' };
const held = (wallet: Wallet) => holdingOf(wallet.view.account!, USDC)?.balance;

/** A new wallet with test money, and USDC bought on Stellar's own exchange. */
async function saver(usdc: string, disk = memoryDisk()): Promise<Wallet> {
  const wallet = await makeWallet({ disk, phrase: newPhrase() });
  await wallet.fund();
  expect(await wallet.addShelf(pin, USDC)).toEqual(done);
  if (usdc === '0') return wallet;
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
        destAsset: toSdk(USDC),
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

/** The end of the day this many days from now. */
const inDays = (days: number) =>
  endOfDay(new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10));

/** Real goals and savings on Stellar's testnet with throwaway wallets. */
describe('savings on testnet', () => {
  it.concurrent(
    'puts money aside for a goal, keeps it shut, and gives it all back',
    async () => {
      const wallet = await saver('10');
      const savings = new Savings(wallet);
      await savings.refresh();
      expect(savings.view.goals).toEqual([]);
      expect(wallet.view.book!.saves).toBe(false);

      const by = inDays(30);
      const wish = { name: 'New roof', target: 4n * ONE, by, shut: true };
      expect(await savings.startGoal(pin, wish)).toEqual(done);
      await savings.refresh();
      const [goal] = savings.view.goals!;
      expect(goal).toMatchObject({ target: 4n * ONE, saved: 0n, by, shut: true });
      expect(wallet.view.book).toMatchObject({
        saves: true,
        goalNames: [{ id: String(goal!.id), name: 'New roof' }],
      });

      expect(await savings.addTo(pin, goal!, 3n * ONE)).toEqual(done);
      await savings.refresh();
      const part = savings.view.goals![0]!;
      expect(part.saved).toBe(3n * ONE);
      await expect(savings.addTo(pin, part, 2n * ONE)).rejects.toMatchObject({
        problem: 'savingTooMuch',
      });
      // The page would not offer this. The contract says no as well.
      await expect(savings.takeBack(pin, { ...part, shut: false })).rejects.toMatchObject({
        problem: 'savingShut',
      });
      expect(await savings.addTo(pin, part, ONE)).toEqual(done);
      await savings.refresh();
      const full = savings.view.goals![0]!;
      expect(await savings.wouldGet(full)).toBe(4n * ONE);
      expect(await savings.takeBack(pin, full)).toEqual(done);
      await Promise.all([savings.refresh(), wallet.refresh()]);
      expect(savings.view.goals).toEqual([]);
      expect(wallet.view.book).toMatchObject({ saves: false, goalNames: [], outbox: null });
      expect(held(wallet)).toBe(10n * ONE);
      const lines = wallet.view.history.map(({ kind, amount, other }) => [kind, amount, other]);
      expect(lines.slice(0, 3)).toEqual([
        ['tookBack', 4n * ONE, null],
        ['putAside', ONE, null],
        ['putAside', 3n * ONE, null],
      ]);
    },
    240_000,
  );

  it.concurrent(
    'puts something aside with each payment, and survives a lost answer',
    async ({ expect }) => {
      const disk = memoryDisk();
      const [wallet, shop] = await Promise.all([saver('10', disk), saver('0')]);
      const to = shop.view.book!.mainAddress;
      await wallet.markChecked(to);
      const savings = new Savings(wallet);
      await savings.refresh();
      expect(savings.view.rule).toBeNull();

      const today = new Date().getUTCDate();
      const rule = { percentBps: 1000, roundUp: ONE, goalId: null, day: Math.min(today, 28) };
      expect(await savings.setRule(pin, rule)).toEqual(done);
      await savings.refresh();
      expect(savings.view.rule).toMatchObject({ ...rule, pile: 0n });

      // 10 in every 100 is 0.125, and rounding 1.25 up to 2 is 0.75.
      const amount = 12_500_000n;
      const aside = await savings.aside(amount);
      expect(aside).toBe(8_750_000n);
      expect(await savings.payAndSave(pin, { toAddress: to, amount, aside })).toEqual(done);
      await Promise.all([savings.refresh(), wallet.refresh(), shop.refresh()]);
      expect(savings.view.rule!.pile).toBe(aside);
      expect(held(shop)).toBe(amount);
      expect(held(wallet)).toBe(10n * ONE - amount - aside);
      expect(wallet.view.history[0]).toMatchObject({ kind: 'sent', other: to, amount, aside });
      expect(shop.view.history[0]).toMatchObject({ kind: 'received', amount });
      expect(shop.view.history[0]).not.toHaveProperty('aside');

      // Into a goal instead, and the page closes the moment it is signed.
      const wish = { name: '', target: 5n * ONE, by: inDays(3), shut: false };
      expect(await savings.startGoal(pin, wish)).toEqual(done);
      await savings.refresh();
      const goalId = savings.view.goals![0]!.id;
      expect(await savings.setRule(pin, { ...rule, goalId })).toEqual(done);
      await savings.refresh();
      const keep = wallet.keepSigned.bind(wallet);
      let xdr = '';
      wallet.keepSigned = async (item) => {
        await keep(item);
        xdr = item.xdr;
        return new Promise(() => undefined);
      };
      void savings.payAndSave(pin, { toAddress: to, amount, aside }).catch(() => undefined);
      await expect.poll(() => xdr, { timeout: 40_000, interval: 500 }).not.toBe('');
      const reopened = await makeWallet({ disk });
      await reopened.unlock(pin);
      expect(await reopened.resume()).toEqual(done);
      const again = new Savings(reopened);
      await again.refresh();
      expect(again.view.goals![0]).toMatchObject({ id: goalId, saved: aside });
      await shop.refresh();
      expect(held(shop)).toBe(2n * amount);

      await expect(again.endRule(pin)).rejects.toMatchObject({ problem: 'savingNotEmpty' });
      if (today > 28) {
        // The pile only opens from the 1st to the 28th.
        await expect(again.openPile(pin, aside)).rejects.toMatchObject({
          problem: 'savingNotToday',
        });
        return;
      }
      expect(await again.openPile(pin, aside)).toEqual(done);
      await again.refresh();
      expect(await again.endRule(pin)).toEqual(done);
      await again.refresh();
      expect(again.view.rule).toBeNull();
    },
    300_000,
  );
});
