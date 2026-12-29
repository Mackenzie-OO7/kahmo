import { StrKey } from '@stellar/stellar-sdk/base';
import {
  sameName,
  spareGoods,
  SPARES,
  themes,
  type Goods,
  type Theme,
  type ThemeId,
} from '@kahmo/disguise';
import { fromUtf8, utf8 } from '../lib/bytes.ts';
import { assetId, KNOWN } from '../stellar/network.ts';
import type { Outgoing } from '../stellar/outbox.ts';

export interface Person {
  /** A Stellar address, or a chain and an address on it. See `abroadId`. */
  address: string;
  name: string;
  /** The user typed this name, so the recovery phrase can't bring it back. */
  typed: boolean;
  /** The user has looked at the real address and said it is right. */
  checked: boolean;
}

/** What one token is called in the disguise. A typed name wins over spare goods. */
export interface TokenDress {
  /** The token's code and issuer. */
  id: string;
  /** Number of the spare goods it wears, the same in both looks. */
  slot: number | null;
  name: string | null;
}

/** One private movement. Nobody else has this record, and the phrase can't bring it back. */
export interface PocketEntry {
  id: string;
  kind: 'filled' | 'paidPrivately' | 'takenOut' | 'receivedPrivately';
  other: string | null;
  /** In stroops, as text. */
  amount: string;
  time: string;
  state: 'going' | 'done' | 'failed';
  /** How many transactions the library said this needs. */
  parts: number;
  /** Written before each transaction is sent, so a crash can be cleared up later. */
  sent: { hash: string; sequence: string; source: string }[];
}

/** Something sent to another chain. Stellar's own record does not say who it was for. */
export interface Trip {
  hash: string;
  to: string;
  at: number;
  /** Circle has delivered it. */
  there: boolean;
  /** Circle tried and gave up. Its signed message can still be used to finish the delivery. */
  failed?: boolean;
}

/** Everything the app keeps while unlocked. Stored only inside the locked everyday box. */
export interface Book {
  v: 1;
  mainAddress: string;
  pocketAddress: string;
  pocketSeed: string;
  nameSecret: string;
  /** Random key for the private payment library's own encrypted storage. */
  pocketStoreKey: string;
  /** The id of the look. It can be a theme that is not on this device any more. */
  theme: string;
  /** Seconds the real details stay visible. */
  peekFor: number;
  /** Minutes without a touch before the app locks. */
  lockAfter: number;
  people: Person[];
  /** Missing in books from before tokens could be added. */
  tokens?: TokenDress[];
  /** Names given or changed since the last spare copy. Missing in older books. */
  newNames?: number;
  /** The names were put in a file at least once. */
  hasCopy?: boolean;
  /** Missing means yes. */
  pet?: boolean;
  outbox: Outgoing | null;
  /** Something is put aside. Missing until that was looked up once. */
  saves?: boolean;
  /** Names the user typed for what they save for. */
  goalNames?: { id: string; name: string }[];
  pocketReady: boolean;
  pocketLog: PocketEntry[];
  /** What the pocket should hold, in stroops. Anything above it came in from someone else. */
  pocketExpected: string | null;
  /** Newest first. Missing until something was sent to another chain. */
  trips?: Trip[];
}

export const findPerson = (book: Book, address: string): Person | undefined =>
  book.people.find((person) => person.address === address);

/** Names the user would lose with this device. */
export const newNames = (book: Book): number => book.newNames ?? book.people.length;

export const nameTaken = (book: Book, name: string, except?: string): boolean =>
  book.people.some((person) => person.address !== except && sameName(person.name, name));

export function putPerson(book: Book, person: Person): Book {
  if (nameTaken(book, person.name, person.address)) throw new Error('name taken');
  const others = book.people.filter((other) => other.address !== person.address);
  const next = { ...book, people: [...others, person] };
  return findPerson(book, person.address)?.name === person.name
    ? next
    : { ...next, newNames: newNames(book) + 1 };
}

const DISGUISES = [themes.timber, themes.sea];

/** What a token is called in one look, or null for a token that was never given a name. */
export function wornBy(book: Book, id: string, look: ThemeId | Theme): Goods | null {
  const theme = typeof look === 'string' ? themes[look] : look;
  const dress = book.tokens?.find((token) => token.id === id);
  if (dress?.name) return { one: dress.name, many: dress.name };
  if (dress && dress.slot !== null) return spareGoods(theme, dress.slot);
  const known = KNOWN.find(({ asset }) => assetId(asset) === id);
  return known ? theme.goods[known.goods] : null;
}

/** Every token that has a name, with every word it goes by in either look. */
const wornNames = (book: Book, except: string): string[] =>
  [
    ...new Set([
      ...KNOWN.map(({ asset }) => assetId(asset)),
      ...(book.tokens ?? []).map((t) => t.id),
    ]),
  ]
    .filter((id) => id !== except)
    .flatMap((id) => DISGUISES.map(({ id: look }) => wornBy(book, id, look as ThemeId)!))
    .flatMap(({ one, many }) => [one, many]);

/** Whether any of these words already belongs to another token, in either look. */
export function goodsTaken(book: Book, token: string, names: readonly string[]): boolean {
  const used = wornNames(book, token);
  return names.some((name) => used.some((other) => sameName(other, name)));
}

const namesOfSlot = (slot: number): string[] =>
  DISGUISES.flatMap((theme) => Object.values(spareGoods(theme, slot)) as string[]);

export const slotTaken = (book: Book, token: string, slot: number): boolean =>
  goodsTaken(book, token, namesOfSlot(slot));

/** The first free spare goods, going round from `start`. */
export function freeSlot(book: Book, token: string, start: number): number {
  for (let round = 0; ; round++)
    for (let i = 0; i < SPARES; i++) {
      const slot = round * SPARES + ((start + i) % SPARES);
      if (!slotTaken(book, token, slot)) return slot;
    }
}

/** Gives a token its name. Throws when another token already goes by it. */
export function putDress(book: Book, dress: TokenDress): Book {
  const next = {
    ...book,
    tokens: [...(book.tokens ?? []).filter((token) => token.id !== dress.id), dress],
  };
  const names = DISGUISES.flatMap(
    ({ id }) => Object.values(wornBy(next, dress.id, id as ThemeId) ?? {}) as string[],
  );
  if (names.length === 0 || goodsTaken(book, dress.id, names)) throw new Error('name taken');
  return next;
}

const LONGEST_LOG = 200;

/** Adds or replaces one line, newest first. */
export const putEntry = (book: Book, entry: PocketEntry): Book => ({
  ...book,
  pocketLog: [entry, ...book.pocketLog.filter((old) => old.id !== entry.id)]
    .sort((a, b) => (a.time < b.time ? 1 : -1))
    .slice(0, LONGEST_LOG),
});

export const dropPerson = (book: Book, address: string): Book => ({
  ...book,
  people: book.people.filter((person) => person.address !== address),
});

export const packBook = (book: Book): Uint8Array => utf8(JSON.stringify(book));

/** Opens a saved book. It was sealed by us, so anything odd means a bug or damage. */
export function unpackBook(bytes: Uint8Array): Book {
  const book = JSON.parse(fromUtf8(bytes)) as Book;
  const good =
    book.v === 1 &&
    StrKey.isValidEd25519PublicKey(book.mainAddress) &&
    StrKey.isValidEd25519PublicKey(book.pocketAddress) &&
    Array.isArray(book.people) &&
    Array.isArray(book.pocketLog);
  if (!good) throw new Error('unreadable book');
  return book;
}
