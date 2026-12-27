import { hmac } from '@noble/hashes/hmac.js';
import { hkdf } from '@noble/hashes/hkdf.js';
import { sha256, sha512 } from '@noble/hashes/sha2.js';
import { generateMnemonic, mnemonicToSeedSync, validateMnemonic } from '@scure/bip39';
import { wordlist } from '@scure/bip39/wordlists/english.js';
import { utf8, wipe } from '../lib/bytes.ts';

const HARDENED = 0x80000000;

/** SLIP-10 for ed25519. Only hardened steps exist, so a child key never reveals its parent. */
function deriveEd25519(seed: Uint8Array, path: readonly number[]): Uint8Array {
  let node = hmac(sha512, utf8('ed25519 seed'), seed);
  for (const step of path) {
    const data = new Uint8Array(37);
    data.set(node.subarray(0, 32), 1);
    new DataView(data.buffer).setUint32(33, step + HARDENED);
    const next = hmac(sha512, node.subarray(32), data);
    wipe(node, data);
    node = next;
  }
  const key = node.slice(0, 32);
  wipe(node);
  return key;
}

/** SEP-5 path m/44'/148'/index'. */
export const accountSeed = (seed: Uint8Array, index: number): Uint8Array =>
  deriveEd25519(seed, [44, 148, index]);

/** Secret behind the codenames. One way: it reveals nothing about the phrase. */
export const nameSecret = (seed: Uint8Array): Uint8Array =>
  hkdf(sha256, seed, utf8('kahmo'), utf8('kahmo/codenames/v1'), 32);

export const newPhrase = (): string => generateMnemonic(wordlist, 256);

/** Accepts messy pasting: extra spaces, line breaks, capitals. */
export const tidyPhrase = (text: string): string =>
  text.normalize('NFKD').trim().toLowerCase().split(/\s+/).join(' ');

export type PhraseProblem = 'length' | 'word' | 'checksum';

export function checkPhrase(
  phrase: string,
): { ok: true } | { ok: false; problem: PhraseProblem; word?: number } {
  const words = phrase.split(' ');
  if (words.length !== 12 && words.length !== 24) return { ok: false, problem: 'length' };
  const unknown = words.findIndex((word) => !wordlist.includes(word));
  if (unknown >= 0) return { ok: false, problem: 'word', word: unknown + 1 };
  return validateMnemonic(phrase, wordlist) ? { ok: true } : { ok: false, problem: 'checksum' };
}

export const phraseToSeed = (phrase: string): Uint8Array => mnemonicToSeedSync(phrase);

export const isPhraseWord = (word: string): boolean => wordlist.includes(word);
