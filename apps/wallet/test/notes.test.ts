import { Keypair } from '@stellar/stellar-sdk/base';
import { describe, expect, it } from 'vitest';
import { newPhrase } from '../src/keys/derive.ts';
import { notesKey, seal } from '../src/keys/vault.ts';
import { fromBase64, randomBytes, toBase64, utf8 } from '../src/lib/bytes.ts';
import { wornBy, type Book, type Person, type TokenDress } from '../src/state/book.ts';
import { BadNotes, LARGEST_FILE, packNotes, readNotes, withNotes } from '../src/state/notes.ts';
import type { HistoryEntry, Horizon } from '../src/stellar/horizon.ts';
import { assetId, KNOWN, XLM } from '../src/stellar/network.ts';
import { makeWallet, memoryDisk, PIN } from './helpers.ts';

const key = () => Keypair.random().publicKey();
const person = (name: string, more: Partial<Person> = {}): Person => ({
  address: key(),
  name,
  typed: true,
  checked: false,
  ...more,
});
const dress = (slot: number | null, name: string | null = null, id = `AQUA:${key()}`) =>
  ({ id, slot, name }) satisfies TokenDress;
const secret = toBase64(randomBytes(32));
const bookOf = (people: Person[], tokens: TokenDress[] = [], nameSecret = secret) =>
  ({ nameSecret, people, tokens, pocketSeed: 'the pocket seed' }) as unknown as Book;
const USDC = assetId(KNOWN[1]!.asset);

describe('the names file', () => {
  it('brings every name back on another device with the same phrase', async () => {
    const book = bookOf(
      [person('Ada', { checked: true }), person('Brave Mango', { typed: false })],
      [dress(3), dress(null, 'roof tiles'), dress(null, 'bricks', assetId(XLM))],
    );
    const notes = await readNotes(bookOf([]), await packNotes(book));
    expect(notes).toEqual({ people: book.people, tokens: book.tokens });
    expect(withNotes(bookOf([]), notes)).toMatchObject(notes);
  });

  it('leaves a damaged entry out rather than making a file that can not open', async () => {
    const ada = person('Ada');
    const book = bookOf([ada, person('Obi', { address: 'GBAD' })], [dress(1, null, 'USDC:GBAD')]);
    expect(await readNotes(book, await packNotes(book))).toEqual({ people: [ada], tokens: [] });
  });

  it('shows nothing about who is inside, not even how many', async () => {
    const people = Array.from({ length: 12 }, (_, i) => person(`Friend ${i}`));
    const [none, many] = [await packNotes(bookOf([])), await packNotes(bookOf(people))];
    expect(none.length).toBe(many.length);
    expect(Object.keys(JSON.parse(many) as object).sort()).toEqual(['data', 'iv', 'v']);
    // Never the same twice, or two files could be told to hold the same names.
    expect(await packNotes(bookOf(people))).not.toBe(many);
  });

  it('refuses a file from another wallet, a changed one, and things that are not one', async () => {
    const good = await packNotes(bookOf([person('Ada')]));
    const other = bookOf([], [], toBase64(randomBytes(32)));
    await expect(readNotes(other, good)).rejects.toThrow(BadNotes);
    const parts = JSON.parse(good) as { v: number; iv: string; data: string };
    const data = fromBase64(parts.data);
    data[20]! ^= 1;
    for (const text of [
      JSON.stringify({ ...parts, data: toBase64(data) }),
      JSON.stringify({ ...parts, v: 2 }),
      good.slice(0, -40),
      '',
      'null',
      '[]',
      '{"v":1}',
      ' '.repeat(LARGEST_FILE + 1),
    ])
      await expect(readNotes(bookOf([]), text)).rejects.toThrow(BadNotes);
  });

  it('refuses names the app would never have saved', async () => {
    const pack = async (inside: unknown) =>
      JSON.stringify({
        v: 1,
        ...(await seal(await notesKey(fromBase64(secret)), 'notes', utf8(JSON.stringify(inside)))),
      });
    const ok = { people: [person('Ada')], tokens: [dress(1)] };
    await expect(readNotes(bookOf([]), await pack(ok))).resolves.toEqual(ok);
    for (const bad of [
      { people: [person('Ada', { address: 'GBAD' })], tokens: [] },
      { people: [person('A\u202eda')], tokens: [] },
      { people: [person('Ada', { checked: 'yes' as unknown as boolean })], tokens: [] },
      { people: [], tokens: [dress(-1)] },
      { people: [], tokens: [dress(1e9)] },
      { people: [], tokens: [dress(null, '000 logs')] },
      { people: [], tokens: [dress(null, 'my aqua')] },
      { people: [], tokens: [dress(1, null, 'nonsense')] },
      { people: [] },
    ])
      await expect(readNotes(bookOf([]), await pack(bad))).rejects.toThrow(BadNotes);
  });

  it('lets the file win, and keeps what only this device knows under a free name', () => {
    const [ada, aqua] = [person('Ada'), dress(null, 'roof tiles')];
    const here = bookOf(
      [{ ...ada, name: 'Ada at work', checked: true }, person('Obi'), person('obi 2')],
      [{ ...aqua, name: 'bricks' }, dress(null, 'roof tiles'), dress(4)],
    );
    const obi = person('Obi');
    const next = withNotes(here, { people: [ada, obi], tokens: [aqua, dress(4)] });
    // Someone already checked here stays checked.
    expect(next.people[0]).toEqual({ ...ada, checked: true });
    expect(next.people.map(({ name }) => name)).toEqual(['Ada', 'Obi', 'Obi 2', 'obi 2 2']);
    expect(next.tokens).toHaveLength(4);
    for (const look of ['timber', 'sea'] as const)
      expect(new Set(next.tokens!.map(({ id }) => wornBy(next, id, look)!.many)).size).toBe(4);
  });

  it('copes with known tokens that swapped names', async () => {
    const swapped = [dress(null, 'nails', USDC), dress(null, 'logs', assetId(XLM))];
    const file = await packNotes(bookOf([], swapped));
    const next = withNotes(bookOf([]), await readNotes(bookOf([]), file));
    expect(wornBy(next, USDC, 'timber')!.many).toBe('nails');
    expect(wornBy(next, assetId(XLM), 'sea')!.many).toBe('logs');
  });
});

describe('names in the wallet', () => {
  const [ada, obi] = [key(), key()];
  const line = (id: string, other: string): HistoryEntry =>
    ({
      id,
      kind: 'received',
      other,
      asset: XLM,
      amount: 5n,
      memo: '',
      time: new Date(1_800_000_000_000),
    }) as unknown as HistoryEntry;
  const horizon = {
    token: () => Promise.resolve(null),
    account: () => Promise.resolve(null),
    crates: () => Promise.resolve([]),
    crate: () => Promise.resolve(null),
    history: () => Promise.resolve([line('2', ada), line('1', obi)]),
  } as unknown as Horizon;

  it('saves someone from the history under the name they already had, unchecked', async () => {
    const wallet = await makeWallet({ phrase: newPhrase(), horizon });
    await wallet.refresh();
    const name = wallet.nameOf(ada);
    await wallet.savePerson(ada);
    expect(wallet.view.book!.people).toEqual([
      { address: ada, name, typed: false, checked: false },
    ]);
    // So a stranger who sends a little money can't become someone you pay without looking.
    await expect(
      wallet.pay({ pin: PIN }, { toAddress: ada, asset: XLM, amount: 1n, memo: '' }),
    ).rejects.toThrow('not checked');
  });

  it('never shows two people under one name, whoever was named first', async () => {
    const wallet = await makeWallet({ phrase: newPhrase(), horizon });
    await wallet.refresh();
    const taken = wallet.nameOf(ada);
    await wallet.savePerson(obi, taken);
    expect(wallet.nameOf(obi)).toBe(taken);
    expect(wallet.nameOf(ada)).not.toBe(taken);
    expect(wallet.nameOf(ada)).not.toBe('');
  });

  it('still names someone in the history after they are removed', async () => {
    const wallet = await makeWallet({ phrase: newPhrase(), horizon });
    await wallet.savePerson(ada, 'Ada');
    await wallet.refresh();
    await wallet.update((book) => ({ ...book, people: [] }));
    expect(wallet.nameOf(ada)).not.toBe('');
    expect(wallet.nameOf(ada)).not.toBe('Ada');
  });

  it('carries typed names to a restored wallet, and changes nothing when the file is wrong', async () => {
    const phrase = newPhrase();
    const [first, restored, stranger] = await Promise.all([
      makeWallet({ phrase, horizon }),
      makeWallet({ phrase, horizon, disk: memoryDisk() }),
      makeWallet({ phrase: newPhrase(), horizon }),
    ]);
    await first.savePerson(ada, 'Ada');
    await first.nameToken(XLM, { typed: 'bricks' });
    let file = '';
    await first.saveCopy((text) => Promise.resolve(Boolean((file = text))));
    await expect(stranger.loadNames(file)).rejects.toThrow(BadNotes);
    expect(stranger.view.book!.people).toEqual([]);
    await restored.refresh();
    await restored.loadNames(file);
    expect(restored.nameOf(ada)).toBe('Ada');
    expect(wornBy(restored.view.book!, assetId(XLM), 'sea')!.many).toBe('bricks');
    expect(restored.view.book!.pocketStoreKey).not.toBe(first.view.book!.pocketStoreKey);
  });
});
