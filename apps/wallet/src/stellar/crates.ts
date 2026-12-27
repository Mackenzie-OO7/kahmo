import { Claimant, Operation, type Transaction } from '@stellar/stellar-sdk/base';
import { fromDecimal, toDecimal, type Stroops } from '../lib/money.ts';
import { XLM, type Asset } from './network.ts';
import {
  BASE_RESERVE,
  builder,
  holdingOf,
  reserveOf,
  spendable,
  toSdk,
  type AccountState,
  type PaymentPlan,
  type PaymentProblem,
} from './payment.ts';

/**
 * A crate is what Stellar calls a claimable balance: money already out of the sender's
 * account, waiting for the receiver to take it.
 */
export interface Crate {
  id: string;
  asset: Asset;
  amount: Stroops;
  /** Whoever pays to keep it on the ledger. Nobody can be named here without signing. */
  from: string;
  /** The other person who may open it, or null. */
  to: string | null;
  time: string;
  /** The rule for when this wallet may open it, as Horizon tells it. */
  rule: unknown;
}

/** How long the receiver has before the sender may take a crate back. */
export const TAKE_BACK_AFTER_DAYS = 7;
/** Stellar keeps 0.5 XLM for each of the two people who may open it. */
export const CRATE_RESERVE = 2n * BASE_RESERVE;

type Json = Record<string, unknown>;
const isJson = (value: unknown): value is Json => typeof value === 'object' && value !== null;

/** Milliseconds, or NaN when the rule has no readable time. */
const timeIn = (rule: Json): number => Number(rule['abs_before_epoch'] ?? NaN) * 1000;

/** Whether a rule allows opening at this moment. A rule it does not know means no. */
export function canOpen(rule: unknown, now: number): boolean {
  return holds(rule, now) === true;
}

/** Null means "can't tell", and stays that way when turned around. */
function holds(rule: unknown, now: number): boolean | null {
  if (!isJson(rule)) return null;
  if (rule['unconditional'] === true) return true;
  if ('abs_before_epoch' in rule) {
    const time = timeIn(rule);
    return Number.isNaN(time) ? null : now < time;
  }
  if ('not' in rule) {
    const inner = holds(rule['not'], now);
    return inner === null ? null : !inner;
  }
  for (const [key, all] of [
    ['and', true],
    ['or', false],
  ] as const) {
    const parts = rule[key];
    if (!Array.isArray(parts) || parts.length === 0) continue;
    const answers = parts.map((part) => holds(part, now));
    if (answers.includes(null)) return null;
    return all ? !answers.includes(false) : answers.includes(true);
  }
  return null;
}

/** For the plain rule "not before this time", the time. */
export function opensFrom(rule: unknown): number | null {
  const inner = isJson(rule) && isJson(rule['not']) ? rule['not'] : null;
  const time = inner ? timeIn(inner) : NaN;
  return Number.isNaN(time) ? null : time;
}

/** Reads one record, seen from `me`. Null when it is not for this wallet or makes no sense. */
export function readCrate(record: Json, me: string): Crate | null {
  const { id, asset, amount, sponsor, last_modified_time: time, claimants } = record;
  if (typeof id !== 'string' || !/^[0-9a-f]{72}$/.test(id)) return null;
  if (typeof asset !== 'string' || typeof amount !== 'string') return null;
  if (typeof sponsor !== 'string' || typeof time !== 'string') return null;
  const people = Array.isArray(claimants) ? claimants.filter(isJson) : [];
  const mine = people.find(({ destination }) => destination === me);
  if (!mine) return null;
  const other = people.find(({ destination }) => destination !== me)?.['destination'];
  const [code, issuer] = asset.split(':') as [string, string?];
  if (asset !== 'native' && !issuer) return null;
  return {
    id,
    asset: issuer ? { code, issuer } : XLM,
    amount: fromDecimal(amount),
    from: sponsor,
    to: typeof other === 'string' ? other : null,
    time,
    rule: mine['predicate'],
  };
}

export type CrateProblem = PaymentProblem | 'crateRoom' | 'crateNotTaken';

/** Finds the reason a crate can't be sent before anything is signed. */
export function crateProblem(plan: PaymentPlan): CrateProblem | null {
  const { from, to, asset, amount, fee } = plan;
  if (plan.toAddress === from.address) return 'self';
  const mine = holdingOf(from, asset);
  if (!mine) return 'noHolding';
  if (!mine.authorized) return 'frozen';
  if (!to) return 'receiverMissing';
  // Accounts that ask for a memo are shared ones, like an exchange. Nobody there opens crates.
  if (to.memoRequired) return 'crateNotTaken';
  const xlm = spendable(from, XLM, fee);
  if (asset.issuer !== null) {
    if (amount > spendable(from, asset, fee)) return 'notEnough';
    if (xlm < CRATE_RESERVE) return 'crateRoom';
    const theirs = holdingOf(to, asset);
    // Having no room yet is fine. That is one of the things a crate is for.
    if (theirs && !theirs.authorized) return 'receiverFrozen';
    if (theirs && theirs.room !== null && amount > theirs.room) return 'receiverFull';
    return null;
  }
  if (xlm < CRATE_RESERVE) return 'crateRoom';
  return amount > xlm - CRATE_RESERVE ? 'notEnough' : null;
}

/** The receiver may open it at any time. The sender may take it back after a week. */
export const buildCrate = (plan: PaymentPlan, now: number): Transaction =>
  builder(plan.from, plan.fee, now)
    .addOperation(
      Operation.createClaimableBalance({
        asset: toSdk(plan.asset),
        amount: toDecimal(plan.amount),
        claimants: [
          new Claimant(plan.toAddress, Claimant.predicateUnconditional()),
          new Claimant(
            plan.from.address,
            Claimant.predicateNot(
              Claimant.predicateBeforeRelativeTime(String(TAKE_BACK_AFTER_DAYS * 86_400)),
            ),
          ),
        ],
      }),
    )
    .build();

export type OpenProblem = 'noFeeMoney' | 'noHolding' | 'frozen' | 'crateFull';

/** Finds the reason a crate can't be opened before anything is signed. */
export function openProblem(from: AccountState, crate: Crate, fee: Stroops): OpenProblem | null {
  const xlm = holdingOf(from, XLM);
  if (!xlm || xlm.balance - xlm.locked - reserveOf(from) < fee) return 'noFeeMoney';
  if (crate.asset.issuer === null || crate.asset.issuer === from.address) return null;
  const mine = holdingOf(from, crate.asset);
  if (!mine) return 'noHolding';
  if (!mine.authorized) return 'frozen';
  return mine.room !== null && crate.amount > mine.room ? 'crateFull' : null;
}

export const buildOpen = (
  from: AccountState,
  crate: Crate,
  fee: Stroops,
  now: number,
): Transaction =>
  builder(from, fee, now)
    .addOperation(Operation.claimClaimableBalance({ balanceId: crate.id }))
    .build();
