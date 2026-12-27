import { DESCRIBERS, THINGS } from './words.ts';

export type NameFor = (address: string) => string;

/**
 * Makes codenames from a secret only this person has.
 *
 * Without the secret nobody can tell which name an address will get, so a lookalike
 * cannot be aimed at a name. Two addresses can still land on the same words by chance,
 * so a name already in use gets a number added.
 */
export async function createNames(secret: Uint8Array): Promise<{
  /** Where to start looking for free goods for a token. The same secret gives the same start. */
  goodsStart(token: string): Promise<number>;
  suggest(address: string, isTaken?: (name: string) => boolean): Promise<string>;
}> {
  if (secret.length < 32) throw new Error('the codename secret must be at least 32 bytes');
  const key = await crypto.subtle.importKey(
    'raw',
    secret.slice(),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const digestOf = async (text: string) =>
    new DataView(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(text)));
  return {
    async goodsStart(token) {
      return (await digestOf(`goods/v1/${token}`)).getUint16(0);
    },
    async suggest(address, isTaken = () => false) {
      const digest = await digestOf(`codename/v1/${address}`);
      const describer = DESCRIBERS[digest.getUint16(0) % DESCRIBERS.length]!;
      const thing = THINGS[digest.getUint16(2) % THINGS.length]!;
      const base = `${describer} ${thing}`;
      if (!isTaken(base)) return base;
      const start = digest.getUint16(4) % 90;
      for (let i = 0; i < 90; i++) {
        const name = `${base} ${10 + ((start + i) % 90)}`;
        if (!isTaken(name)) return name;
      }
      throw new Error('no free codename');
    },
  };
}

const SPACES = /\s+/g;
// Letters, marks, digits, spaces and a few joiners. Blocks invisible and direction-changing characters.
const ALLOWED = /^[\p{L}\p{M}\p{N} '’.-]+$/u;

/** Checks a name the user typed. Returns the tidy name, or null if it can't be used. */
export function tidyName(input: string): string | null {
  const name = input.normalize('NFC').replace(SPACES, ' ').trim();
  if (name.length < 1 || [...name].length > 28 || !ALLOWED.test(name)) return null;
  return name;
}

/** Two names that would look the same to a person count as the same. */
export const sameName = (a: string, b: string): boolean =>
  a.normalize('NFKC').toLocaleLowerCase('en') === b.normalize('NFKC').toLocaleLowerCase('en');
