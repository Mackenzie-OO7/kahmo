import {
  Account,
  Asset as SdkAsset,
  Memo,
  Operation,
  TransactionBuilder,
  type Transaction,
} from '@stellar/stellar-sdk/base';
import { ONE, toDecimal, type Stroops } from '../lib/money.ts';
import { NETWORK, sameAsset, XLM, type Asset } from './network.ts';

export interface Holding {
  asset: Asset;
  balance: Stroops;
  /** Locked in open offers. */
  locked: Stroops;
  /** How much more this account may take in. Null for XLM, which has no limit. */
  room: Stroops | null;
  authorized: boolean;
}

export interface AccountState {
  address: string;
  sequence: string;
  holdings: Holding[];
  /** Entries this account must keep a reserve for, beyond the first two. */
  reserveEntries: number;
  memoRequired: boolean;
}

/** Stellar keeps 0.5 XLM back for each entry, and every account starts with two. */
export const BASE_RESERVE = ONE / 2n;
export const PAYMENT_LIFETIME_SECONDS = 120;

export const reserveOf = (account: AccountState): Stroops =>
  BigInt(2 + account.reserveEntries) * BASE_RESERVE;

export const holdingOf = (account: AccountState, asset: Asset): Holding | undefined =>
  account.holdings.find((holding) => sameAsset(holding.asset, asset));

/** The most this account can send of one token, after reserves, open offers and the fee. */
export function spendable(account: AccountState, asset: Asset, fee: Stroops): Stroops {
  const holding = holdingOf(account, asset);
  if (!holding || !holding.authorized) return 0n;
  const free = holding.balance - holding.locked;
  const left = asset.issuer === null ? free - reserveOf(account) - fee : free;
  return left > 0n ? left : 0n;
}

export type PaymentProblem =
  | 'self'
  | 'notEnough'
  | 'noFeeMoney'
  | 'noHolding'
  | 'frozen'
  | 'receiverMissing'
  | 'openingTooSmall'
  | 'receiverCannotHold'
  | 'receiverFull'
  | 'receiverFrozen'
  | 'memoNeeded'
  | 'memoTooLong';

export interface PaymentPlan {
  from: AccountState;
  /** Null when the receiving account does not exist yet. */
  to: AccountState | null;
  toAddress: string;
  asset: Asset;
  amount: Stroops;
  fee: Stroops;
  memo: string;
}

/** Finds the reason a payment would fail before anything is signed. */
export function paymentProblem(plan: PaymentPlan): PaymentProblem | null {
  const { from, to, asset, amount, fee, memo } = plan;
  if (plan.toAddress === from.address) return 'self';
  if (new TextEncoder().encode(memo).length > 28) return 'memoTooLong';
  const mine = holdingOf(from, asset);
  if (!mine) return 'noHolding';
  if (!mine.authorized) return 'frozen';
  const xlm = holdingOf(from, XLM);
  if (!xlm || xlm.balance - xlm.locked - reserveOf(from) < fee) return 'noFeeMoney';
  if (amount > spendable(from, asset, fee)) return 'notEnough';
  if (!to) {
    if (asset.issuer !== null) return 'receiverMissing';
    return amount < 2n * BASE_RESERVE ? 'openingTooSmall' : null;
  }
  if (to.memoRequired && !memo) return 'memoNeeded';
  if (asset.issuer !== null && asset.issuer !== to.address) {
    const theirs = holdingOf(to, asset);
    if (!theirs) return 'receiverCannotHold';
    if (!theirs.authorized) return 'receiverFrozen';
    if (theirs.room !== null && amount > theirs.room) return 'receiverFull';
  }
  return null;
}

export const toSdk = (asset: Asset): SdkAsset =>
  asset.issuer === null ? SdkAsset.native() : new SdkAsset(asset.code, asset.issuer);

export function builder(from: AccountState, fee: Stroops, now: number): TransactionBuilder {
  return new TransactionBuilder(new Account(from.address, from.sequence), {
    fee: fee.toString(),
    networkPassphrase: NETWORK.passphrase,
    timebounds: { minTime: 0, maxTime: Math.floor(now / 1000) + PAYMENT_LIFETIME_SECONDS },
  });
}

/** `now` should be the network's clock, since the phone's clock can be wrong. */
export function buildPayment(plan: PaymentPlan, now: number): Transaction {
  const amount = toDecimal(plan.amount);
  const tx = builder(plan.from, plan.fee, now).addOperation(
    plan.to
      ? Operation.payment({ destination: plan.toAddress, asset: toSdk(plan.asset), amount })
      : Operation.createAccount({ destination: plan.toAddress, startingBalance: amount }),
  );
  if (plan.memo) tx.addMemo(Memo.text(plan.memo));
  return tx.build();
}

export type ShelfProblem = 'goodsHeld' | 'goodsOwn' | 'goodsRoom' | 'goodsNotEmpty' | 'noFeeMoney';

/** Finds the reason a token can't be added or removed before anything is signed. */
export function shelfProblem(
  from: AccountState,
  asset: Asset,
  want: 'add' | 'remove',
  fee: Stroops,
): ShelfProblem | null {
  const holding = holdingOf(from, asset);
  const free = spendable(from, XLM, fee);
  if (want === 'remove') {
    if (!holding || asset.issuer === null || holding.balance > 0n || holding.locked > 0n)
      return 'goodsNotEmpty';
    const xlm = holdingOf(from, XLM);
    // Removing frees a reserve only afterwards, so the fee has to be there already.
    return !xlm || xlm.balance - xlm.locked - reserveOf(from) < fee ? 'noFeeMoney' : null;
  }
  if (asset.issuer === from.address) return 'goodsOwn';
  if (holding) return 'goodsHeld';
  return free < BASE_RESERVE ? 'goodsRoom' : null;
}

/** Lets an account hold a token, or stop holding it. Stellar calls this a trustline. */
export const buildShelf = (
  from: AccountState,
  asset: Asset,
  want: 'add' | 'remove',
  fee: Stroops,
  now: number,
): Transaction =>
  builder(from, fee, now)
    .addOperation(
      Operation.changeTrust({ asset: toSdk(asset), ...(want === 'remove' && { limit: '0' }) }),
    )
    .build();
