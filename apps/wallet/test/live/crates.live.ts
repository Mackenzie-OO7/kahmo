import {
  Account,
  Asset as SdkAsset,
  Claimant,
  Operation,
  TransactionBuilder,
} from '@stellar/stellar-sdk/base';
import { expect, it } from 'vitest';
import { newPhrase } from '../../src/keys/derive.ts';
import { ONE } from '../../src/lib/money.ts';
import type { Wallet } from '../../src/state/wallet.ts';
import { canOpen, opensFrom } from '../../src/stellar/crates.ts';
import { NETWORK, XLM } from '../../src/stellar/network.ts';
import { holdingOf } from '../../src/stellar/payment.ts';
import { makeWallet, PIN } from '../helpers.ts';

const pin = { pin: PIN };
const WEEK = 7 * 24 * 60 * 60 * 1000;
const addressOf = (wallet: Wallet) => wallet.view.book!.mainAddress;

/** Sends something the app itself never does. */
async function byHand(wallet: Wallet, step: Parameters<TransactionBuilder['addOperation']>[0]) {
  const { sequence } = (await wallet.tools.horizon.account(addressOf(wallet)))!;
  const tx = new TransactionBuilder(new Account(addressOf(wallet), sequence), {
    fee: '10000',
    networkPassphrase: NETWORK.passphrase,
  })
    .addOperation(step)
    .setTimeout(60)
    .build();
  await wallet.signWithMain(pin, (key) => tx.sign(key));
  return wallet.tools.horizon.submit(tx.toXDR());
}

const cratesOf = async (wallet: Wallet) => {
  await wallet.refresh();
  return wallet.view.crates;
};
const eventually = (look: () => Promise<unknown>) =>
  expect.poll(look, { timeout: 30_000, interval: 1000 });

/** Crates on Stellar's testnet with throwaway wallets. */
it('sends a crate, opens it, and takes one back only when it is time', async () => {
  const [ada, obi, maker] = await Promise.all(
    [1, 2, 3].map(() => makeWallet({ phrase: newPhrase() })),
  );
  if (!ada || !obi || !maker) throw new Error('no wallets');
  await Promise.all([ada.fund(), obi.fund(), maker.fund()]);
  const asset = { code: 'CRATE', issuer: addressOf(maker) };
  const sdkAsset = new SdkAsset(asset.code, asset.issuer);
  await Promise.all([ada, obi].map((wallet) => wallet.peek(pin, 100_000)));
  ada.markCompared(asset);
  expect(await ada.addShelf(pin, asset)).toEqual({ state: 'done' });
  const stock = Operation.payment({
    destination: addressOf(ada),
    asset: sdkAsset,
    amount: '50',
  });
  expect(await byHand(maker, stock)).toEqual({ state: 'done' });

  // Obi never added this token, so a plain payment is refused and a crate is not.
  await ada.markChecked(addressOf(obi));
  const agreed = { toAddress: addressOf(obi), asset, amount: 20n * ONE };
  await expect(ada.pay(pin, { ...agreed, memo: '' })).rejects.toMatchObject({
    problem: 'receiverCannotHold',
  });
  await ada.refresh();
  const before = ada.view.account!.reserveEntries;
  expect(await ada.sendCrate(pin, agreed)).toEqual({ state: 'done' });

  await eventually(async () => (await cratesOf(ada)).length).toBe(1);
  await eventually(async () => (await cratesOf(obi)).length).toBe(1);
  const [mine, theirs] = [ada.view.crates[0]!, obi.view.crates[0]!];
  // Stellar keeps half an XLM for each of the two people who may open it.
  expect(ada.view.account!.reserveEntries).toBe(before + 2);
  expect(theirs).toMatchObject({ from: addressOf(ada), asset, amount: 20n * ONE });
  expect(canOpen(theirs.rule, Date.now())).toBe(true);
  expect(canOpen(mine.rule, Date.now())).toBe(false);
  expect(Math.abs(opensFrom(mine.rule)! - Date.parse(mine.time) - WEEK)).toBeLessThan(10_000);

  // The app refuses to take it back early, and so does the network when asked directly.
  await expect(ada.openCrate(pin, mine)).rejects.toMatchObject({ problem: 'crateGone' });
  const early = await byHand(ada, Operation.claimClaimableBalance({ balanceId: mine.id }));
  expect(early.state).not.toBe('done');

  await expect(obi.openCrate(pin, theirs)).rejects.toMatchObject({ problem: 'noHolding' });
  obi.markCompared(asset);
  expect(await obi.addShelf(pin, asset)).toEqual({ state: 'done' });
  expect(await obi.openCrate(pin, theirs)).toEqual({ state: 'done' });
  await expect(obi.openCrate(pin, theirs)).rejects.toMatchObject({ problem: 'crateGone' });
  await eventually(async () => (await cratesOf(obi)).length).toBe(0);
  expect(holdingOf(obi.view.account!, asset)?.balance).toBe(20n * ONE);
  await eventually(async () => {
    await obi.refresh();
    return obi.view.history[0];
  }).toMatchObject({ kind: 'crateOpened', other: addressOf(ada), asset, amount: 20n * ONE });
  await ada.refresh();
  expect(ada.view.account!.reserveEntries).toBe(before);

  // The same kind of crate with a wait of one second, because nobody can test for a week.
  const short = Operation.createClaimableBalance({
    asset: SdkAsset.native(),
    amount: '3',
    claimants: [
      new Claimant(addressOf(obi), Claimant.predicateUnconditional()),
      new Claimant(
        addressOf(ada),
        Claimant.predicateNot(Claimant.predicateBeforeRelativeTime('1')),
      ),
    ],
  });
  expect(await byHand(ada, short)).toEqual({ state: 'done' });
  await eventually(async () => {
    const [one] = await cratesOf(ada);
    return one !== undefined && canOpen(one.rule, (await ada.tools.horizon.now()).time);
  }).toBe(true);
  expect(await ada.openCrate(pin, ada.view.crates[0]!)).toEqual({ state: 'done' });
  await eventually(async () => {
    await ada.refresh();
    return ada.view.history.slice(0, 2);
  }).toMatchObject([
    { kind: 'crateTakenBack', asset: XLM, amount: 3n * ONE },
    { kind: 'crateSent', other: addressOf(obi), asset: XLM, amount: 3n * ONE },
  ]);
}, 110_000);
