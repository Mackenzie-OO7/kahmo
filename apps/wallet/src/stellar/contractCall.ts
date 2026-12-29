import { TransactionBuilder, type Transaction } from '@stellar/stellar-sdk/base';
import { ONE, type Stroops } from '../lib/money.ts';
import { NETWORK } from './network.ts';

export class NotAllowed extends Error {
  constructor(readonly why: string) {
    super(`refused to sign: ${why}`);
    this.name = 'NotAllowed';
  }
}

/** Private payments cost about half an XLM in network fees on testnet. Nothing should cost more than this. */
export const MOST_NETWORK_FEE: Stroops = 2n * ONE;

type Json = { [key: string]: unknown };
const isJson = (value: unknown): value is Json =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

export function need(ok: boolean, why: string): asserts ok {
  if (!ok) throw new NotAllowed(why);
}

export const field = (from: unknown, key: string): unknown => {
  need(isJson(from), `no ${key}`);
  return from[key];
};

export interface ContractCall {
  tx: Transaction;
  contract: unknown;
  name: unknown;
  args: unknown[];
  /** Everything else the signature would permit, such as a transfer. */
  inner: unknown[];
}

/**
 * Opens a transaction that something else built. It has to be one call to one contract, paid for
 * and signed by one account, with nothing hidden beside it.
 */
export function openCall(
  xdr: string,
  signer: string,
  mostFee: Stroops = MOST_NETWORK_FEE,
): ContractCall {
  const tx = TransactionBuilder.fromXDR(xdr, NETWORK.passphrase);
  need(!('innerTransaction' in tx), 'fee bump');
  need(tx.source === signer, 'wrong account');
  need(BigInt(tx.fee) <= mostFee, 'fee too high');
  need(tx.operations.length === 1, 'more than one step');
  const op = tx.operations[0]!;
  need(op.type === 'invokeHostFunction', 'not a contract call');
  need(op.source === undefined || op.source === tx.source, 'other source account');

  const call = field(JSON.parse(JSON.stringify(op.func)), 'invoke_contract');
  const contract = field(call, 'contract_address');
  const name = field(call, 'function_name');
  const args = field(call, 'args');
  need(Array.isArray(args), 'no arguments');

  const inner: unknown[] = [];
  for (const entry of op.auth ?? []) {
    const auth: unknown = JSON.parse(JSON.stringify(entry));
    need(field(auth, 'credentials') === 'source_account', 'signs for someone else');
    const root = field(auth, 'root_invocation');
    const rootCall = field(field(root, 'function'), 'contract_fn');
    need(
      field(rootCall, 'contract_address') === contract && field(rootCall, 'function_name') === name,
      'permits another call',
    );
    const below = field(root, 'sub_invocations');
    need(Array.isArray(below), 'no permissions');
    inner.push(...(below as unknown[]));
  }
  return { tx, contract, name, args: args as unknown[], inner };
}
