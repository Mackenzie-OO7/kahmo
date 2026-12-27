import { ONE } from '../lib/money.ts';
import { spendable, type AccountState } from '../stellar/payment.ts';
import { XLM, type Asset } from '../stellar/network.ts';
import { newNames, type Book } from './book.ts';

/** What the pet gets up for. Never how much there is, or whether it goes up or down. */
export type Need =
  { kind: 'payment' | 'pocket' | 'fees' | 'names' } | { kind: 'held'; asset: Asset };

/** Enough for a private payment or two. A normal payment costs far less. */
export const FEE_MONEY = ONE;

/** With a copy already made, a few new names can wait. Asking after each one is nagging. */
export const ENOUGH_NEW_NAMES = 5;

const uncopied = (book: Book): boolean =>
  (book.people.length > 0 || Boolean(book.tokens?.length)) &&
  newNames(book) >= (book.hasCopy ? ENOUGH_NEW_NAMES : 1);

/**
 * The one thing to show first. A held token comes last, because it can last for months and
 * the user can't end it. It must never hide something they can fix.
 */
export function petNeed(book: Book, account: AccountState): Need | null {
  if (book.outbox) return { kind: 'payment' };
  if (book.pocketLog.some(({ state }) => state === 'going')) return { kind: 'pocket' };
  if (spendable(account, XLM, 0n) < FEE_MONEY) return { kind: 'fees' };
  if (uncopied(book)) return { kind: 'names' };
  const held = account.holdings.find(({ authorized }) => !authorized);
  return held ? { kind: 'held', asset: held.asset } : null;
}
