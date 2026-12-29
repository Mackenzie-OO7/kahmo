import { StrKey } from '@stellar/stellar-sdk/base';
import { tidyGoodsName, tidyName } from '@kahmo/disguise';
import { isAbroad } from '../abroad/chains.ts';
import { notesKey, seal, unseal, type Sealed } from '../keys/vault.ts';
import { fromBase64, fromUtf8, utf8 } from '../lib/bytes.ts';
import { assetId, parseToken, XLM } from '../stellar/network.ts';
import {
  findPerson,
  freeSlot,
  nameTaken,
  newNames,
  putDress,
  putPerson,
  type Book,
  type Person,
  type TokenDress,
} from './book.ts';

/** Every name in the book. No keys, no amounts and no payments. */
export interface Notes {
  people: Person[];
  tokens: TokenDress[];
}

export class BadNotes extends Error {
  constructor() {
    super('bad notes');
    this.name = 'BadNotes';
  }
}

/** Far more than thousands of names need. Stops a wrong file from freezing the page. */
export const LARGEST_FILE = 4_000_000;
/** Files grow in steps this big, so their size does not tell how many people are inside. */
const STEP = 4096;

const goodPerson = (person: Person): boolean =>
  (StrKey.isValidEd25519PublicKey(person.address) || isAbroad(person.address)) &&
  tidyName(person.name) === person.name &&
  typeof person.typed === 'boolean' &&
  typeof person.checked === 'boolean';

function goodDress({ id, slot, name }: TokenDress): boolean {
  const token = id === assetId(XLM) ? { ok: true as const, asset: XLM } : parseToken(id, '');
  if (!token.ok || assetId(token.asset) !== id) return false;
  if (slot !== null && !(Number.isInteger(slot) && slot >= 0 && slot < 10_000)) return false;
  if (name === null) return true;
  const tidy = tidyGoodsName(name, token.asset.code);
  return tidy.ok && tidy.name === name;
}

export async function packNotes(book: Book): Promise<string> {
  // One bad entry must not make a whole file unreadable later, when it is needed.
  const people = book.people.filter(goodPerson);
  const tokens = (book.tokens ?? []).filter(goodDress);
  const plain = utf8(JSON.stringify({ people, tokens }));
  // Trailing spaces mean nothing in JSON.
  const padded = new Uint8Array(Math.ceil(plain.length / STEP) * STEP).fill(0x20);
  padded.set(plain);
  const key = await notesKey(fromBase64(book.nameSecret));
  return JSON.stringify({ v: 1, ...(await seal(key, 'notes', padded)) });
}

/** Opens a names file. Only a file made with the same recovery phrase opens. */
export async function readNotes(book: Book, text: string): Promise<Notes> {
  try {
    if (text.length > LARGEST_FILE) throw new BadNotes();
    const file = JSON.parse(text) as Sealed & { v: number };
    if (file.v !== 1) throw new BadNotes();
    const key = await notesKey(fromBase64(book.nameSecret));
    const { people, tokens } = JSON.parse(fromUtf8(await unseal(key, 'notes', file))) as Notes;
    if (!people.every(goodPerson) || !tokens.every(goodDress)) throw new BadNotes();
    return { people, tokens };
  } catch {
    throw new BadNotes();
  }
}

function freeName(book: Book, name: string): string {
  if (!nameTaken(book, name)) return name;
  const short = [...name].slice(0, 24).join('').trim();
  for (let i = 2; ; i++) if (!nameTaken(book, `${short} ${i}`)) return `${short} ${i}`;
}

/**
 * The names in the file replace the ones here. Anyone and anything only this device knows
 * stays, with a small change to its name if the file already uses it.
 */
export function withNotes(book: Book, notes: Notes): Book {
  const people = notes.people.map((person) => ({
    ...person,
    checked: person.checked || findPerson(book, person.address)?.checked === true,
  }));
  let next: Book = { ...book, people, tokens: notes.tokens, newNames: 0, hasCopy: true };
  for (const person of book.people)
    if (!findPerson(next, person.address))
      next = putPerson(next, { ...person, name: freeName(next, person.name) });
  for (const dress of book.tokens ?? []) {
    if (notes.tokens.some(({ id }) => id === dress.id)) continue;
    if (dress.name) next = { ...next, newNames: newNames(next) + 1 };
    try {
      next = putDress(next, dress);
    } catch {
      next = putDress(next, { id: dress.id, slot: freeSlot(next, dress.id, 0), name: null });
    }
  }
  return next;
}
