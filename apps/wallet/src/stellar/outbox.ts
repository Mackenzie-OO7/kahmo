import type { Transaction } from '@stellar/stellar-sdk/base';
import type { Horizon } from './horizon.ts';

/**
 * A payment that was signed. It is saved before it is sent, so a crash, a refresh or a
 * lost connection can never turn into a second payment.
 */
export interface Outgoing {
  hash: string;
  xdr: string;
  /** Network time in seconds after which this can never be accepted. */
  expires: number;
  toAddress: string;
  asset: string;
  amount: string;
  /** What the user was doing, so the app can say so after a restart. */
  kind: 'payment' | 'shelf' | 'crate' | 'open' | 'savings' | 'abroad';
}

/** What to keep of a signed transaction, and what it was for. */
export const outgoing = (
  tx: Transaction,
  about: Pick<Outgoing, 'toAddress' | 'asset' | 'amount' | 'kind'>,
): Outgoing => ({
  ...about,
  hash: Array.from(tx.hash(), (byte) => byte.toString(16).padStart(2, '0')).join(''),
  xdr: tx.toXDR(),
  expires: Number(tx.timeBounds!.maxTime),
});

export type Settled =
  | { state: 'done' }
  | { state: 'failed'; code: string }
  /** It never reached the ledger and never can. Safe to try again. */
  | { state: 'expired' }
  | { state: 'waiting' };

/** Finds out what happened to a payment. Never guesses. */
export async function settle(
  horizon: Pick<Horizon, 'now' | 'outcome'>,
  item: Outgoing,
): Promise<Settled> {
  // The clock is read first. If time is already up and the hash is still missing, it is final.
  const { time } = await horizon.now();
  const outcome = await horizon.outcome(item.hash);
  if (outcome === 'done') return { state: 'done' };
  if (outcome === 'failed') return { state: 'failed', code: 'on_ledger' };
  return time / 1000 > item.expires ? { state: 'expired' } : { state: 'waiting' };
}

export interface SendSteps {
  horizon: Pick<Horizon, 'now' | 'outcome' | 'submit'>;
  /** Must finish writing before it resolves. */
  save(item: Outgoing): Promise<void>;
  wait(ms: number): Promise<void>;
}

/** Sends a signed payment and stays with it until the ledger gives a final answer. */
export async function deliver(item: Outgoing, steps: SendSteps): Promise<Settled> {
  await steps.save(item);
  return follow(item, steps, true);
}

/**
 * Stays with a payment. Sending the same signed payment again can't pay twice.
 *
 * `neverSent` matters when the network refuses it. A refusal of the very first try is final.
 * After that, "sequence already used" can be this same payment, accepted moments ago and not
 * visible yet, so only the ledger or the expiry time may end the wait.
 */
export async function follow(
  item: Outgoing,
  steps: Omit<SendSteps, 'save'>,
  neverSent = false,
): Promise<Settled> {
  for (let attempt = 0; attempt < 60; attempt++) {
    const result = await steps.horizon.submit(item.xdr);
    if (result.state === 'done') return result;
    if (result.state === 'refused' && neverSent && attempt === 0)
      return { state: 'failed', code: result.code };
    const settled = await settle(steps.horizon, item).catch((): Settled => ({ state: 'waiting' }));
    if (settled.state !== 'waiting') return settled;
    await steps.wait(Math.min(1000 * 2 ** attempt, 5000));
  }
  return { state: 'waiting' };
}
