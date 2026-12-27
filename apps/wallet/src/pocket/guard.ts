import { TransactionBuilder, type Transaction } from '@stellar/stellar-sdk/base';
import { ONE, type Stroops } from '../lib/money.ts';
import { NETWORK } from '../stellar/network.ts';

/** What the app is about to do. The private payment library may only ask for exactly this. */
export type Allowed =
  | { act: 'register'; registry: string; owner: string }
  | { act: 'fill'; pool: string; token: string; signer: string; total: Stroops }
  | { act: 'pay'; pool: string; signer: string }
  | { act: 'takeOut'; pool: string; signer: string; amount: Stroops; to: string };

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

function need(ok: boolean, why: string): asserts ok {
  if (!ok) throw new NotAllowed(why);
}

const field = (from: unknown, key: string): unknown => {
  need(isJson(from), `no ${key}`);
  return from[key];
};

/** Reads one entry of a contract map argument. */
function mapEntry(arg: unknown, name: string): unknown {
  const entries = field(arg, 'map');
  need(Array.isArray(entries), 'not a map');
  const found = entries.filter((entry) => field(field(entry, 'key'), 'symbol') === name);
  need(found.length === 1, `no single ${name}`);
  return field(found[0], 'val');
}

/**
 * Opens a transaction the library wants signed and refuses it unless it does what the user
 * asked and nothing else. For a private payment the receiver and amount are inside the proof,
 * so they can't be checked here. Everything that is visible is.
 */
export function checkTransaction(xdr: string, allowed: Allowed): Transaction {
  const tx = TransactionBuilder.fromXDR(xdr, NETWORK.passphrase);
  need(!('innerTransaction' in tx), 'fee bump');
  need(
    tx.source === (allowed.act === 'register' ? allowed.owner : allowed.signer),
    'wrong account',
  );
  need(BigInt(tx.fee) <= MOST_NETWORK_FEE, 'fee too high');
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

  if (allowed.act === 'register') {
    need(contract === allowed.registry && name === 'register', 'wrong contract');
    need(args.length === 2 && inner.length === 0, 'unexpected arguments');
    need(field(mapEntry(args[0], 'owner'), 'address') === allowed.owner, 'wrong owner');
    return tx;
  }

  need(contract === allowed.pool && name === 'transact', 'wrong contract');
  need(args.length === 3, 'unexpected arguments');
  need(field(args[2], 'address') === allowed.signer, 'wrong sender');
  const moved = field(mapEntry(args[1], 'ext_amount'), 'i256');
  need(typeof moved === 'string' && /^-?\d+$/.test(moved), 'no amount');
  const amount = BigInt(moved);
  const receiver = field(mapEntry(args[1], 'recipient'), 'address');

  if (allowed.act === 'fill') {
    need(amount === allowed.total && receiver === allowed.pool, 'wrong amount');
    need(inner.length <= 1, 'permits more than one transfer');
    for (const entry of inner) {
      const transfer = field(field(entry, 'function'), 'contract_fn');
      const [from, to, sum, ...rest] = field(transfer, 'args') as unknown[];
      need(
        field(transfer, 'contract_address') === allowed.token &&
          field(transfer, 'function_name') === 'transfer' &&
          field(from, 'address') === allowed.signer &&
          field(to, 'address') === allowed.pool &&
          field(sum, 'i128') === String(allowed.total) &&
          rest.length === 0 &&
          (field(entry, 'sub_invocations') as unknown[]).length === 0,
        'permits another transfer',
      );
    }
    return tx;
  }

  need(inner.length === 0, 'permits a transfer');
  // Joining small notes first moves nothing out of the pool.
  const nothingLeaves = amount === 0n && receiver === allowed.pool;
  if (allowed.act === 'pay') need(nothingLeaves, 'money would leave the pool');
  else
    need(
      nothingLeaves || (amount === -allowed.amount && receiver === allowed.to),
      'wrong amount or receiver',
    );
  return tx;
}

/**
 * The library signs two kinds of message with the pocket key: one its private keys are made
 * from, and one that ties those keys to the pocket in the public registry. Nothing else.
 */
export function checkMessage(message: string, registry: string, owner: string): void {
  const start = `Privacy Pool Key Registration [v1]\nRegistry: ${registry}\nAccount: ${owner}\n`;
  const keys = /^Note key: 0x[0-9a-f]{64}\nEncryption key: 0x[0-9a-f]+$/;
  if (message.startsWith(start) && keys.test(message.slice(start.length))) return;
  need(/^Privacy Pool Key Derivation \[v1\] \([^\n]{1,200}/.test(message), 'unknown message');
}
