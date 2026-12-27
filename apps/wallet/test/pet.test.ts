import { describe, expect, it } from 'vitest';
import { themes } from '@kahmo/disguise';
import { putPerson, type Book } from '../src/state/book.ts';
import { withNotes } from '../src/state/notes.ts';
import { ENOUGH_NEW_NAMES, FEE_MONEY, petNeed } from '../src/state/pet.ts';
import { XLM, type Asset } from '../src/stellar/network.ts';
import type { AccountState } from '../src/stellar/payment.ts';
import { real } from '../src/words/real.ts';

const ADA = 'GA5WUJ54Z23KILLCUOUNAKTPBVZWKMQVO4O6EQ5GHLAERIMLLHNCSKYH';
const OBI = 'GCJOJQV2JK7RVRSD64WPIWETTAKIMJA3HC7MLZ3VURDQTWIWL27ZFMUJ';
const LOGS: Asset = { code: 'USDC', issuer: OBI };
const empty = { people: [], tokens: [], outbox: null, pocketLog: [] } as unknown as Book;
const person = (address: string, name: string) => ({ address, name, typed: true, checked: false });

/** Holds one unlocked token, so 1.5 XLM is always kept back. */
const account = (xlm: bigint, authorized = true): AccountState => ({
  address: ADA,
  sequence: '1',
  reserveEntries: 1,
  memoRequired: false,
  holdings: [
    { asset: LOGS, balance: 5n, locked: 0n, room: 5n, authorized },
    { asset: XLM, balance: xlm, locked: 0n, room: null, authorized: true },
  ],
});
const KEPT = 15_000_000n;
const plenty = account(1_000_000_000n);
const going = { state: 'going' } as Book['pocketLog'][number];
const outbox = {} as Book['outbox'];

describe('what the pet gets up for', () => {
  it('sleeps when nothing needs the user', () => {
    expect(petNeed(empty, plenty)).toBeNull();
    expect(petNeed({ ...empty, pocketLog: [{ ...going, state: 'done' }] }, plenty)).toBeNull();
    expect(petNeed({ ...empty, pocketLog: [{ ...going, state: 'failed' }] }, plenty)).toBeNull();
  });

  it('counts only XLM that can really be spent', () => {
    expect(petNeed(empty, account(KEPT + FEE_MONEY))).toBeNull();
    expect(petNeed(empty, account(KEPT + FEE_MONEY - 1n))).toEqual({ kind: 'fees' });
    expect(petNeed(empty, account(0n))).toEqual({ kind: 'fees' });
    const offers = account(KEPT + FEE_MONEY);
    offers.holdings[1]!.locked = 1n;
    expect(petNeed(empty, offers)).toEqual({ kind: 'fees' });
  });

  it('shows the most pressing thing, and a held token never hides one that can be fixed', () => {
    const all = {
      ...putPerson(empty, person(ADA, 'Ada')),
      outbox,
      pocketLog: [going],
    };
    const poor = account(0n, false);
    expect(petNeed(all, poor)).toEqual({ kind: 'payment' });
    expect(petNeed({ ...all, outbox: null }, poor)).toEqual({ kind: 'pocket' });
    const quiet = { ...all, outbox: null, pocketLog: [] };
    expect(petNeed(quiet, poor)).toEqual({ kind: 'fees' });
    const held = account(1_000_000_000n, false);
    expect(petNeed(quiet, held)).toEqual({ kind: 'names' });
    expect(petNeed(empty, held)).toEqual({ kind: 'held', asset: LOGS });
  });
});

describe('names without a spare copy', () => {
  const ada = putPerson(empty, person(ADA, 'Ada'));
  const copied = { ...ada, newNames: 0 };

  it('are noticed when a name is new or changed, not when an address was checked', () => {
    expect(petNeed(copied, plenty)).toBeNull();
    const checked = putPerson(copied, { ...person(ADA, 'Ada'), checked: true });
    expect(petNeed(checked, plenty)).toBeNull();
    const renamed = putPerson(copied, person(ADA, 'Ada B'));
    expect(petNeed(renamed, plenty)).toEqual({ kind: 'names' });
  });

  it('wait until there are a few once a copy exists, so the pet does not nag', () => {
    let book: Book = { ...copied, hasCopy: true };
    for (let i = 1; i < ENOUGH_NEW_NAMES; i++) {
      book = putPerson(book, person(ADA, `Ada ${i}`));
      expect(petNeed(book, plenty)).toBeNull();
    }
    expect(petNeed(putPerson(book, person(ADA, 'Ada')), plenty)).toEqual({ kind: 'names' });
  });

  it('do not count when the wallet picked the goods by itself', () => {
    const picked = { ...empty, tokens: [{ id: `USDC:${OBI}`, slot: 2, name: null }] };
    expect(petNeed(picked, plenty)).toBeNull();
  });

  it('are noticed in a book from before the pet, and gone once everyone is removed', () => {
    const { newNames: _, ...old } = ada;
    expect(petNeed(old, plenty)).toEqual({ kind: 'names' });
    expect(petNeed({ ...ada, people: [] }, plenty)).toBeNull();
  });

  it('are settled by loading a file, unless this device knows someone the file does not', () => {
    const file = { people: [person(ADA, 'Ada')], tokens: [] };
    expect(petNeed(withNotes(ada, file), plenty)).toBeNull();
    const more = withNotes(putPerson(ada, person(OBI, 'Obi')), file);
    expect(more.newNames).toBe(1);
  });
});

it('every look has a place for the name of a held token', () => {
  for (const { words } of [themes.timber, themes.sea, real])
    expect(words.pet.held).toContain('{goods}');
});
