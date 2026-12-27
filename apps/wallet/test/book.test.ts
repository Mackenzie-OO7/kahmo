import { Keypair } from '@stellar/stellar-sdk/base';
import { describe, expect, it } from 'vitest';
import {
  dropPerson,
  findPerson,
  packBook,
  putPerson,
  unpackBook,
  type Book,
} from '../src/state/book.ts';

const key = () => Keypair.random().publicKey();
const book: Book = {
  v: 1,
  mainAddress: key(),
  pocketAddress: key(),
  pocketSeed: 'a',
  nameSecret: 'b',
  pocketStoreKey: 'c',
  theme: 'timber',
  peekFor: 10,
  lockAfter: 5,
  people: [],
  outbox: null,
  pocketReady: false,
  pocketLog: [],
  pocketExpected: null,
};
const person = (name: string, address = key()) => ({ address, name, typed: false, checked: false });

describe('address book', () => {
  it('survives saving', () => {
    const full = putPerson(book, person('Ọlá'));
    expect(unpackBook(packBook(full))).toEqual(full);
  });

  it('never lets two people share a name', () => {
    const one = putPerson(book, person('Brave Mango'));
    expect(() => putPerson(one, person('brave mango'))).toThrow('name taken');
  });

  it('updates, finds and removes one person', () => {
    const ada = person('Ada');
    const updated = putPerson(putPerson(book, ada), { ...ada, checked: true });
    expect(updated.people).toHaveLength(1);
    expect(findPerson(updated, ada.address)?.checked).toBe(true);
    expect(dropPerson(updated, ada.address).people).toEqual([]);
  });

  it('refuses a damaged book', () => {
    expect(() => unpackBook(packBook({ ...book, mainAddress: 'G' }))).toThrow();
    expect(() => unpackBook(new Uint8Array([1, 2]))).toThrow();
  });
});
