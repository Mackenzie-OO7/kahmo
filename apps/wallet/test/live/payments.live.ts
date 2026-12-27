import { describe, expect, it } from 'vitest';
import { newPhrase } from '../../src/keys/derive.ts';
import { ONE } from '../../src/lib/money.ts';
import { createHorizon } from '../../src/stellar/horizon.ts';
import { KNOWN, XLM } from '../../src/stellar/network.ts';
import { holdingOf } from '../../src/stellar/payment.ts';
import { makeWallet, memoryDisk, PIN } from '../helpers.ts';

const pin = { pin: PIN };
const USDC = KNOWN.find((known) => known.name === 'USDC')!.asset;

/** Real payments on Stellar's testnet with throwaway wallets. */
describe('testnet', () => {
  it('opens, pays, survives a lost answer and never pays twice', async () => {
    const disk = memoryDisk();
    const real = createHorizon();
    const [ada, obi] = await Promise.all([
      makeWallet({ disk, phrase: newPhrase() }),
      makeWallet({ phrase: newPhrase() }),
    ]);
    const [adaAddress, obiAddress] = [ada, obi].map((wallet) => wallet.view.book!.mainAddress);
    await ada.refresh();
    expect(ada.view.account).toBeNull();
    await ada.fund();
    expect(holdingOf(ada.view.account!, XLM)?.balance).toBe(10_000n * ONE);

    // Obi has no account yet, so this payment opens it.
    await ada.markChecked(obiAddress!);
    const pay = (amount: bigint, memo = '') =>
      ada.pay(pin, { toAddress: obiAddress!, asset: XLM, amount, memo });
    await expect(pay(ONE - 1n)).rejects.toMatchObject({ problem: 'openingTooSmall' });
    expect(await pay(5n * ONE)).toEqual({ state: 'done' });
    expect(await pay(12_345_678n, 'rent')).toEqual({ state: 'done' });
    expect(await obi.addShelf(pin, USDC)).toEqual({ state: 'done' });

    // The network accepts a payment, but the answer never arrives and the app is closed.
    ada.tools.horizon.submit = async (xdr) => {
      await real.submit(xdr);
      return new Promise(() => undefined);
    };
    void pay(2n * ONE);
    await expect
      .poll(
        async () => {
          const hash = ada.view.book?.outbox?.hash;
          return hash ? real.outcome(hash) : 'missing';
        },
        { timeout: 40_000, interval: 1000 },
      )
      .toBe('done');
    const reopened = await makeWallet({ disk });
    await reopened.unlock(pin);
    expect(await reopened.resume()).toEqual({ state: 'done' });

    await obi.refresh();
    expect(holdingOf(obi.view.account!, XLM)?.balance).toBeGreaterThan(8n * ONE);
    expect(holdingOf(obi.view.account!, USDC)?.balance).toBe(0n);
    const lines = obi.view.history.map((line) => [line.kind, line.amount, line.memo, line.other]);
    expect(lines).toEqual([
      ['received', 2n * ONE, '', adaAddress],
      ['received', 12_345_678n, 'rent', adaAddress],
      ['opened', 5n * ONE, '', adaAddress],
    ]);
  }, 110_000);
});
