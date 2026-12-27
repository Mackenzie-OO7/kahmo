import {
  Account,
  Asset as SdkAsset,
  Operation,
  TransactionBuilder,
} from '@stellar/stellar-sdk/base';
import { expect, it } from 'vitest';
import { newPhrase } from '../../src/keys/derive.ts';
import { ONE } from '../../src/lib/money.ts';
import { wornBy } from '../../src/state/book.ts';
import type { Wallet } from '../../src/state/wallet.ts';
import { assetId, KNOWN, NETWORK } from '../../src/stellar/network.ts';
import { holdingOf } from '../../src/stellar/payment.ts';
import { makeWallet, PIN } from '../helpers.ts';

const pin = { pin: PIN };

/** Sends something the app itself never does, as a throwaway issuer. */
async function asIssuer(
  maker: Wallet,
  ...steps: Parameters<TransactionBuilder['addOperation']>[0][]
) {
  const address = maker.view.book!.mainAddress;
  const { sequence } = (await maker.tools.horizon.account(address))!;
  const builder = new TransactionBuilder(new Account(address, sequence), {
    fee: '10000',
    networkPassphrase: NETWORK.passphrase,
  });
  for (const step of steps) builder.addOperation(step);
  const tx = builder.setTimeout(60).build();
  await maker.signWithMain(pin, (key) => tx.sign(key));
  expect(await maker.tools.horizon.submit(tx.toXDR())).toEqual({ state: 'done' });
}

/** A token from a throwaway issuer: looked up, added, received, sent and removed on testnet. */
it('adds, uses and removes a token the app does not know', async () => {
  const [ada, maker] = await Promise.all([
    makeWallet({ phrase: newPhrase() }),
    makeWallet({ phrase: newPhrase() }),
  ]);
  const [adaAddress, issuer] = [ada, maker].map((wallet) => wallet.view.book!.mainAddress) as [
    string,
    string,
  ];
  const asset = { code: 'KahmoTest', issuer };
  expect(await ada.lookUp(asset)).toBeNull();
  await Promise.all([ada.fund(), maker.fund()]);
  // 2 lets the issuer freeze, 8 lets it take back. The second needs the first.
  await asIssuer(maker, Operation.setOptions({ setFlags: 10, homeDomain: 'kahmo.example' }));

  expect(await ada.lookUp(asset)).toEqual({
    site: 'kahmo.example',
    holders: 0,
    needsApproval: false,
    canFreeze: true,
    canTakeBack: true,
    rulesFixed: false,
  });
  await expect(ada.addShelf(pin, asset)).rejects.toThrow('not checked');
  await ada.peek(pin, 30_000);
  ada.markCompared(asset);
  expect(await ada.addShelf(pin, asset, { typed: 'roof tiles' })).toEqual({ state: 'done' });

  const sdkAsset = new SdkAsset(asset.code, issuer);
  await asIssuer(
    maker,
    Operation.payment({ destination: adaAddress, asset: sdkAsset, amount: '50' }),
  );
  await expect
    .poll(
      async () => {
        await ada.refresh();
        return holdingOf(ada.view.account!, asset)?.balance;
      },
      { timeout: 20_000, interval: 1000 },
    )
    .toBe(50n * ONE);
  expect(wornBy(ada.view.book!, assetId(asset), 'sea')!.many).toBe('roof tiles');
  await expect(ada.removeShelf(pin, asset)).rejects.toMatchObject({ problem: 'goodsNotEmpty' });

  await ada.markChecked(issuer);
  const back = { toAddress: issuer, asset, amount: 50n * ONE, memo: '' };
  expect(await ada.pay(pin, back)).toEqual({ state: 'done' });
  expect(await ada.removeShelf(pin, asset)).toEqual({ state: 'done' });
  await ada.refresh();
  expect(holdingOf(ada.view.account!, asset)).toBeUndefined();
  expect(ada.view.account!.reserveEntries).toBe(0);
}, 110_000);

it('reads what Circle can do with its own USDC', async () => {
  const { asset } = KNOWN.find((known) => known.name === 'USDC')!;
  const wallet = await makeWallet({ phrase: newPhrase() });
  const facts = await wallet.lookUp(asset as { code: string; issuer: string });
  expect(facts!.holders).toBeGreaterThan(1000);
  expect(facts!.canFreeze).toBe(true);
}, 30_000);
