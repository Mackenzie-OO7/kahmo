import { Keypair } from '@stellar/stellar-sdk/base';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  accountSeed,
  checkPhrase,
  nameSecret,
  newPhrase,
  phraseToSeed,
  tidyPhrase,
} from '../src/keys/derive.ts';
import { pinProblem, waitAfter } from '../src/keys/pin.ts';

const address = (phrase: string, index: number) =>
  Keypair.fromRawEd25519Seed(Buffer.from(accountSeed(phraseToSeed(phrase), index))).publicKey();

describe('recovery phrase', () => {
  // Published test vectors from SEP-5.
  it.each([
    [
      'illness spike retreat truth genius clock brain pass fit cave bargain toe',
      0,
      'GDRXE2BQUC3AZNPVFSCEZ76NJ3WWL25FYFK6RGZGIEKWE4SOOHSUJUJ6',
    ],
    [
      'illness spike retreat truth genius clock brain pass fit cave bargain toe',
      1,
      'GBAW5XGWORWVFE2XTJYDTLDHXTY2Q2MO73HYCGB3XMFMQ562Q2W2GJQX',
    ],
    [
      'bench hurt jump file august wise shallow faculty impulse spring exact slush thunder author capable act festival slice deposit sauce coconut afford frown better',
      0,
      'GC3MMSXBWHL6CPOAVERSJITX7BH76YU252WGLUOM5CJX3E7UCYZBTPJQ',
    ],
  ])('matches SEP-5: %s account %i', (phrase, index, expected) => {
    expect(address(phrase, index)).toBe(expected);
  });

  it('makes a valid 24-word phrase that differs every time', () => {
    const phrases = Array.from({ length: 50 }, newPhrase);
    expect(new Set(phrases).size).toBe(50);
    for (const phrase of phrases) {
      expect(phrase.split(' ')).toHaveLength(24);
      expect(checkPhrase(phrase)).toEqual({ ok: true });
    }
  });

  it('gives the main wallet, the pocket and the codenames unrelated secrets', () => {
    const seed = phraseToSeed(newPhrase());
    const all = [accountSeed(seed, 0), accountSeed(seed, 1), nameSecret(seed)];
    expect(new Set(all.map((bytes) => Buffer.from(bytes).toString('hex'))).size).toBe(3);
  });

  it('accepts messy pasting and explains what is wrong', () => {
    const good = newPhrase();
    expect(tidyPhrase(`  ${good.toUpperCase().replaceAll(' ', ' \n ')} `)).toBe(good);
    expect(checkPhrase('one two')).toEqual({ ok: false, problem: 'length' });
    const typo = good.split(' ');
    typo[4] = 'zzzz';
    expect(checkPhrase(typo.join(' '))).toEqual({ ok: false, problem: 'word', word: 5 });
    expect(checkPhrase(Array(24).fill('zoo').join(' '))).toEqual({
      ok: false,
      problem: 'checksum',
    });
  });
});

describe('PIN rules', () => {
  it.each([
    ['12345', 'short'],
    ['', 'short'],
    ['000000', 'repeated'],
    ['123456', 'sequence'],
    ['987654', 'sequence'],
    ['1234567890', 'sequence'],
    ['121212', 'common'],
    ['Password', 'common'],
  ])('refuses %s', (pin, problem) => expect(pinProblem(pin)).toBe(problem));

  it.each(['482915', 'green tractor 9', 'ọkụkọ na-acha'])('accepts %s', (pin) =>
    expect(pinProblem(pin)).toBeNull(),
  );

  it('never shortens the wait as failures grow', async () => {
    expect(waitAfter(4)).toBe(0);
    expect(waitAfter(5)).toBe(30_000);
    await fc.assert(
      fc.property(fc.nat(5000), (n) => {
        expect(waitAfter(n + 1)).toBeGreaterThanOrEqual(waitAfter(n));
        expect(waitAfter(n)).toBeLessThanOrEqual(900_000);
      }),
    );
  });
});
