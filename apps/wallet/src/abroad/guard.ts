import type { Transaction } from '@stellar/stellar-sdk/base';
import { ONE, type Stroops } from '../lib/money.ts';
import { need, openCall } from '../stellar/contractCall.ts';
import type { Destination } from './chains.ts';
import { MINTER, USDC_CONTRACT } from './contracts.ts';

/** One of the two transactions it takes to send abroad, exactly as the user agreed to it. */
export type AllowedTrip = { me: string; amount: Stroops } & (
  | { act: 'allow'; until: number }
  /** `amount` is everything that leaves. Circle may keep up to `shipping` of it. */
  | { act: 'ship'; to: Destination; shipping: Stroops }
);

/** The most Stellar may take for each of the two. */
export const MOST_FEE = ONE / 4n;

export interface Call {
  contract: string;
  name: string;
  args: unknown[];
}

const address = (value: string) => ({ address: value });
const i128 = (value: bigint) => ({ i128: String(value) });
const bytes32 = (hex: string) => ({ bytes: hex.toLowerCase().padStart(64, '0') });
/** Wait until the burn is final, which on Stellar takes seconds. */
const FINAL = 2000;
/** "cctp-forward", which asks Circle to finish the delivery, so the receiver has nothing to do. */
const FORWARD = { bytes: '636374702d666f7277617264'.padEnd(64, '0') };

/** The one call that does what was agreed. */
export function expected(allowed: AllowedTrip): Call {
  const { me, amount } = allowed;
  if (allowed.act === 'allow')
    return {
      contract: USDC_CONTRACT,
      name: 'approve',
      args: [address(me), address(MINTER), i128(amount), { u32: allowed.until }],
    };
  const { to, shipping } = allowed;
  return {
    contract: MINTER,
    name: 'deposit_for_burn_with_hook',
    args: [
      address(me),
      i128(amount),
      { u32: to.chain.domain },
      bytes32(to.address.slice(2)),
      address(USDC_CONTRACT),
      // Anyone may finish the delivery. It can only ever go to the receiver.
      bytes32(''),
      i128(shipping),
      { u32: FINAL },
      FORWARD,
    ],
  };
}

/** Refuses to sign unless the transaction does what the user agreed to and nothing else. */
export function checkTrip(xdr: string, allowed: AllowedTrip): Transaction {
  const { tx, contract, name, args, inner } = openCall(xdr, allowed.me, MOST_FEE);
  const right = expected(allowed);
  need(contract === right.contract && name === right.name, 'wrong contract');
  need(JSON.stringify(args) === JSON.stringify(right.args), 'other arguments');
  need(inner.length === 0, 'permits something else');
  // Without an end, a lost answer could never be settled.
  need(Number(tx.timeBounds?.maxTime ?? 0) > 0, 'never expires');
  return tx;
}
