import {
  Account,
  Operation,
  TransactionBuilder,
  type Transaction,
} from '@stellar/stellar-sdk/base';
import { describe, expect, it } from 'vitest';
import { checkMessage, checkTransaction, NotAllowed, type Allowed } from '../src/pocket/guard.ts';
import { NETWORK } from '../src/stellar/network.ts';
import real from './fixtures/pool-transactions.json' with { type: 'json' };
import { POOL } from './helpers.ts';

/** Real transactions from testnet, made by the library this app uses. */
const open = (xdr: string) => TransactionBuilder.fromXDR(xdr, NETWORK.passphrase) as Transaction;
const TOKEN = 'CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC';
const REGISTRY = 'CCBS7EWK4FVHAZ6FFYDHCPCWCWQCXANQFCACVI4R5357KY6NQNWR4EXS';
const signer = {
  fill: open(real.fill).source,
  pay: open(real.pay).source,
  takeOut: open(real.takeOut).source,
};

const fill: Allowed = {
  act: 'fill',
  pool: POOL,
  token: TOKEN,
  signer: signer.fill,
  total: 101_000_000n,
};
const pay: Allowed = { act: 'pay', pool: POOL, signer: signer.pay };
const takeOut: Allowed = {
  act: 'takeOut',
  pool: POOL,
  signer: signer.takeOut,
  amount: 10_000_000n,
  to: signer.takeOut,
};
const register: Allowed = {
  act: 'register',
  registry: REGISTRY,
  owner: open(real.register).source,
};

describe('signature check', () => {
  it('lets the real ones through', () => {
    checkTransaction(real.fill, fill);
    checkTransaction(real.pay, pay);
    checkTransaction(real.takeOut, takeOut);
    checkTransaction(real.register, register);
  });

  const other = signer.pay;
  it.each<[string, string, Allowed]>([
    ['a fill for one stroop more', real.fill, { ...fill, total: 101_000_001n }],
    ['a fill from another account', real.fill, { ...fill, signer: other }],
    ['a fill into another pool', real.fill, { ...fill, pool: REGISTRY }],
    ['a fill of another token', real.fill, { ...fill, token: REGISTRY }],
    ['a fill when a private payment was asked for', real.fill, { ...pay, signer: signer.fill }],
    [
      'a withdrawal when a private payment was asked for',
      real.takeOut,
      { ...pay, signer: signer.takeOut },
    ],
    ['a withdrawal of another amount', real.takeOut, { ...takeOut, amount: 9_999_999n }],
    ['a withdrawal to another account', real.takeOut, { ...takeOut, to: other }],
    ['a payment when setting up was asked for', real.pay, { ...register, owner: signer.pay }],
    [
      'setting up when a payment was asked for',
      real.register,
      { ...pay, signer: open(real.register).source },
    ],
    ['setting up through another contract', real.register, { ...register, registry: POOL }],
  ])('refuses %s', (_name, xdr, allowed) => {
    expect(() => checkTransaction(xdr, allowed)).toThrow(NotAllowed);
  });

  const rebuilt = (
    change: (builder: TransactionBuilder, tx: Transaction) => void,
    fee?: string,
  ) => {
    const tx = open(real.pay);
    const options = {
      fee: fee ?? tx.fee,
      networkPassphrase: NETWORK.passphrase,
      timebounds: { minTime: 0, maxTime: 0 },
    };
    const builder = new TransactionBuilder(new Account(tx.source, '1'), options);
    change(builder, tx);
    return builder.build().toXDR();
  };
  const op = (tx: Transaction) => tx.operations[0] as Operation.InvokeHostFunction;

  it('refuses anything added, and a silly fee', () => {
    const plain = (builder: TransactionBuilder, tx: Transaction) =>
      void builder.addOperation(
        Operation.invokeHostFunction({ func: op(tx).func, auth: op(tx).auth ?? [] }),
      );
    checkTransaction(rebuilt(plain), pay);
    expect(() => checkTransaction(rebuilt(plain, '20000001'), pay)).toThrow('fee too high');
    const extra = rebuilt((builder, tx) => {
      plain(builder, tx);
      builder.addOperation(Operation.bumpSequence({ bumpTo: '9' }));
    });
    expect(() => checkTransaction(extra, pay)).toThrow('more than one step');
    const lender = rebuilt((builder, tx) => {
      const source = signer.fill;
      builder.addOperation(
        Operation.invokeHostFunction({ func: op(tx).func, auth: op(tx).auth ?? [], source }),
      );
    });
    expect(() => checkTransaction(lender, pay)).toThrow('other source account');
    const sneaky = rebuilt((builder, tx) => {
      builder.addOperation(
        Operation.invokeHostFunction({ func: op(tx).func, auth: op(open(real.fill)).auth ?? [] }),
      );
    });
    expect(() => checkTransaction(sneaky, pay)).toThrow(NotAllowed);
    const plainPayment = rebuilt(
      (builder) => void builder.addOperation(Operation.bumpSequence({ bumpTo: '9' })),
    );
    expect(() => checkTransaction(plainPayment, pay)).toThrow('not a contract call');
  });

  it('signs only the two key messages', () => {
    const me = signer.pay;
    const line = (registry: string, owner: string) =>
      `Privacy Pool Key Registration [v1]\nRegistry: ${registry}\nAccount: ${owner}\nNote key: 0x${'a'.repeat(64)}\nEncryption key: 0x${'b'.repeat(2368)}`;
    checkMessage('Privacy Pool Key Derivation [v1] (x)', REGISTRY, me);
    checkMessage(line(REGISTRY, me), REGISTRY, me);
    for (const text of [
      '',
      'Log in to example.com',
      ' Privacy Pool Key Derivation [v1] (',
      line(POOL, me),
      line(REGISTRY, signer.fill),
      `${line(REGISTRY, me)}\nmore`,
    ])
      expect(() => checkMessage(text, REGISTRY, me)).toThrow(NotAllowed);
  });
});
