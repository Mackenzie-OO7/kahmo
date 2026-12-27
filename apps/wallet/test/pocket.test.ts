import { Keypair } from '@stellar/stellar-sdk/base';
import { describe, expect, it } from 'vitest';
import { createSigner, outcomeOf, patiently } from '../src/pocket/pocket.ts';
import type { PocketEntry } from '../src/state/book.ts';
import type { AccountState } from '../src/stellar/payment.ts';
import real from './fixtures/pool-transactions.json' with { type: 'json' };
import { POOL } from './helpers.ts';

const time = '2026-12-27T00:00:00.000Z';
const at = (minutes: number) => Date.parse(time) + minutes * 60_000;
const sent = (hash: string) => ({ hash, sequence: '10', source: 'G' });
const entry = (hashes: string[], parts = 1): PocketEntry => ({
  id: '1',
  kind: 'paidPrivately',
  other: 'G',
  amount: '1',
  time,
  state: 'going',
  parts,
  sent: hashes.map(sent),
});
const network = (outcomes: Record<string, 'done' | 'failed' | 'missing'>, sequence = '9') => ({
  outcome: (hash: string) => Promise.resolve(outcomes[hash] ?? 'missing'),
  account: () => Promise.resolve({ sequence } as AccountState),
});

describe('a private movement that was cut off', () => {
  it.each<[string, PocketEntry, ReturnType<typeof network>, number, string | null]>([
    ['was never signed', entry([]), network({}), 0, 'failed'],
    ['reached the ledger', entry(['a']), network({ a: 'done' }), 0, 'done'],
    ['failed on the ledger', entry(['a']), network({ a: 'failed' }), 0, 'failed'],
    ['is missing, a moment ago', entry(['a']), network({}, '10'), 1, null],
    ['is missing and its number is used up', entry(['a']), network({}, '10'), 3, 'failed'],
    ['is missing and could still land', entry(['a']), network({}, '9'), 9, null],
    ['is missing and forgotten', entry(['a']), network({}, '9'), 11, 'failed'],
    ['did both of its parts', entry(['a', 'b'], 2), network({ a: 'done', b: 'done' }), 0, 'done'],
    ['joined notes but never paid', entry(['a'], 2), network({ a: 'done' }), 0, 'failed'],
    [
      'has a second part nobody can find yet',
      entry(['a', 'b'], 2),
      network({ a: 'done' }),
      1,
      null,
    ],
  ])('%s', async (_name, item, horizon, minutes, result) => {
    expect(await outcomeOf(item, horizon, at(minutes))).toBe(result);
  });
});

describe('the pocket signer', () => {
  const key = Keypair.random();
  const message = 'Privacy Pool Key Derivation [v1] (x)';

  it('signs messages the way SEP-53 says', async () => {
    const signer = createSigner(key, null, 0, () => Promise.resolve());
    const result = await signer.signMessage(message);
    const signature = Buffer.from((result as { signedMessage: string }).signedMessage, 'base64');
    const bytes = new TextEncoder().encode(`Stellar Signed Message:\n${message}`);
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
    expect(key.verify(digest, signature)).toBe(true);
  });

  it('refuses when nothing was asked for, when used up, and for contracts', async () => {
    const pay = { act: 'pay', pool: POOL, signer: key.publicKey() } as const;
    const nothing = () => Promise.resolve();
    await expect(createSigner(key, null, 5, nothing).signTransaction(real.pay)).rejects.toThrow(
      'nothing was asked',
    );
    await expect(createSigner(key, pay, 0, nothing).signTransaction(real.pay)).rejects.toThrow(
      'nothing was asked',
    );
    // A real payment, but of another account.
    await expect(createSigner(key, pay, 1, nothing).signTransaction(real.pay)).rejects.toThrow(
      'wrong account',
    );
    await expect(createSigner(key, pay, 1, nothing).signAuthEntry('x')).rejects.toThrow(
      'never signs',
    );
  });
});

describe('waiting for a busy database', () => {
  const late = new Error('operation timed out after 2000 ms');
  const answers = (...list: (Error | string)[]) => {
    let asked = 0;
    const ask = () => {
      const next = list[Math.min(asked++, list.length - 1)]!;
      return next instanceof Error ? Promise.reject(next) : Promise.resolve(next);
    };
    return { ask, asked: () => asked };
  };

  it('asks again until it answers', async () => {
    const { ask, asked } = answers(late, late, 'yes');
    expect(await patiently(ask, () => true, 1000, 1)).toBe('yes');
    expect(asked()).toBe(3);
  });

  it('never repeats once something was signed, and never repeats other problems', async () => {
    const signed = answers(late, 'yes');
    await expect(patiently(signed.ask, () => false, 1000, 1)).rejects.toBe(late);
    expect(signed.asked()).toBe(1);
    const other = answers(new Error('no money'), 'yes');
    await expect(patiently(other.ask, () => true, 1000, 1)).rejects.toThrow('no money');
  });

  it('gives up in the end', async () => {
    await expect(patiently(answers(late).ask, () => true, 20, 5)).rejects.toBe(late);
  });
});
