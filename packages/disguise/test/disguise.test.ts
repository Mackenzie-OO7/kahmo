import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  createNames,
  DESCRIBERS,
  findLeaks,
  renameFuel,
  sameName,
  spareGoods,
  SPARES,
  themes,
  THINGS,
  tidyGoodsName,
  tidyName,
} from '../src/index.ts';

const secret = (fill: number) => new Uint8Array(32).fill(fill);
const fakeAddress = (n: number) => `G${n.toString(32).toUpperCase().padStart(55, 'A')}`;

describe('word lists', () => {
  it('have the promised sizes and no repeats', () => {
    expect(DESCRIBERS).toHaveLength(128);
    expect(THINGS).toHaveLength(256);
    expect(new Set(DESCRIBERS).size).toBe(128);
    expect(new Set(THINGS).size).toBe(256);
  });

  it('contain nothing that gives a wallet away', () => {
    expect(findLeaks([...DESCRIBERS, ...THINGS].join(' '))).toEqual([]);
  });
});

describe('codenames', () => {
  it('stay the same for one person and differ between people', async () => {
    const [mine, again, theirs] = await Promise.all([1, 1, 2].map((n) => createNames(secret(n))));
    const people = Array.from({ length: 200 }, (_, n) => fakeAddress(n));
    const names = async (maker: typeof mine) =>
      Promise.all(people.map((address) => maker!.suggest(address)));
    expect(await names(mine)).toEqual(await names(again));
    const [a, b] = [await names(mine), await names(theirs)];
    expect(a.filter((name, i) => name === b[i]).length).toBeLessThan(3);
  });

  it('never gives two people in one book the same name', async () => {
    const maker = await createNames(secret(3));
    const used = new Set<string>();
    for (let n = 0; n < 3000; n++) {
      const name = await maker.suggest(fakeAddress(n), (text) => used.has(text));
      expect(used.has(name)).toBe(false);
      used.add(name);
    }
  });

  it('spreads evenly, so no name is easy to hit', async () => {
    const maker = await createNames(secret(4));
    const count = new Map<string, number>();
    for (let n = 0; n < 6400; n++) {
      const word = (await maker.suggest(fakeAddress(n))).split(' ')[0]!;
      count.set(word, (count.get(word) ?? 0) + 1);
    }
    expect(count.size).toBe(128);
    expect(Math.max(...count.values())).toBeLessThan(90);
  });

  it('refuses a short secret', async () => {
    await expect(createNames(new Uint8Array(16))).rejects.toThrow();
  });
});

describe('typed names', () => {
  it.each([
    ['  Ada   Obi ', 'Ada Obi'],
    ['Ọlá', 'Ọlá'],
    ["Mama Ngozi's", "Mama Ngozi's"],
  ])('tidies %s', (input, output) => expect(tidyName(input)).toBe(output.normalize('NFC')));

  it.each(['', '   ', 'a'.repeat(29), '<b>Ada</b>', 'Ada\u202Ebo', 'A\u200Bda', '=1+1'])(
    'refuses %j',
    (input) => expect(tidyName(input)).toBeNull(),
  );

  it('never lets markup or hidden characters through', async () => {
    await fc.assert(
      fc.property(fc.string({ unit: 'binary', maxLength: 40 }), (text) => {
        const name = tidyName(text);
        if (name !== null) expect(name).not.toMatch(/[<>&"\p{Cf}\p{Cc}]/u);
      }),
    );
  });

  it('treats lookalike capitals and widths as the same name', () => {
    expect(sameName('Brave Mango', 'brave ＭＡＮＧＯ')).toBe(true);
    expect(sameName('Brave Mango', 'Brave Melon')).toBe(false);
  });
});

describe('themes', () => {
  const strings = (value: unknown): string[] =>
    typeof value === 'string'
      ? [value]
      : typeof value === 'object' && value !== null
        ? Object.values(value).flatMap(strings)
        : [];

  it.each(Object.values(themes))('$id says nothing about money', (theme) => {
    const { id: _id, ...said } = theme;
    const leaks = strings(said).flatMap((text) => findLeaks(text).map((leak) => [leak.text, text]));
    expect(leaks).toEqual([]);
  });

  it.each(Object.values(themes))('$id never shouts, dashes or leaves a gap', (theme) => {
    for (const text of strings(theme)) {
      expect(text.trim()).toBe(text);
      expect(text).not.toMatch(/[\u2013\u2014!]|^$/);
    }
  });

  it('use their own names for places and goods', () => {
    const { timber, sea } = themes;
    for (const key of [
      'title',
      'home',
      'stock',
      'people',
      'send',
      'history',
      'pocket',
      'code',
    ] as const)
      expect(timber.words[key]).not.toBe(sea.words[key]);
    for (const theme of Object.values(themes))
      expect(new Set(Object.values(theme.goods).map((goods) => goods.many)).size).toBe(4);
  });
});

describe('leak checker', () => {
  it.each([
    'GDRXE2BQUC3AZNPVFSCEZ76NJ3WWL25FYFK6RGZGIEKWE4SOOHSUJUJ6',
    'GDRX...JUJ6',
    'GDRX…JUJ6',
    '20 USDC',
    'A crypto wallet',
    'Made by Kahmo',
    '$20',
    '₦500',
    'e4afed3a9e5480a6246f6aa77732b70913c6be22b4fde3354aecf77cb4cf9b56',
  ])('catches %s', (text) => expect(findLeaks(text).length).toBeGreaterThan(0));

  it('catches details it is told about, and passes a clean screen', () => {
    expect(findLeaks('Delivered to Ada', ['Ada'])).toHaveLength(1);
    expect(findLeaks('Delivered to Brave Mango, 20 logs')).toEqual([]);
  });
});

describe('names for tokens', () => {
  it('have a drawing for each spare, and never repeat or give anything away', () => {
    for (const theme of Object.values(themes)) {
      expect(theme.more).toHaveLength(SPARES);
      const usual = Object.values(theme.goods).map(({ many }) => many);
      const all = Array.from({ length: 60 }, (_, slot) => spareGoods(theme, slot));
      expect(new Set([...usual, ...all.map(({ many }) => many)]).size).toBe(64);
      expect(findLeaks(all.map(({ one, many }) => `${one} ${many}`).join('\n'))).toEqual([]);
    }
  });

  it('refuse a name that tells what the token is, or reads as part of the number', () => {
    const check = (name: string, code = 'AQUA') => tidyGoodsName(name, code);
    expect(check('  roof   tiles ')).toEqual({ ok: true, name: 'roof tiles' });
    expect(check('A boats', 'B')).toMatchObject({ ok: true });
    for (const name of ['', '000 logs', "'logs", '-5', '<b>x</b>', 'x'.repeat(29)])
      expect(check(name), name).toEqual({ ok: false, problem: 'goodsNameBad' });
    for (const name of ['my USDC', 'myusdc', 'U.S.D.C', 'x l m', 'dollars', 'aqua marine', 'Aq-ua'])
      expect(check(name), name).toEqual({ ok: false, problem: 'goodsNameTells' });
    expect(check('B side', 'B')).toEqual({ ok: false, problem: 'goodsNameTells' });
  });

  it('follow through every sentence when the fee goods are renamed', () => {
    for (const theme of Object.values(themes)) {
      const { one, many } = theme.goods.xlm;
      const renamed = renameFuel(theme, { one: 'brick', many: 'bricks' });
      const text = JSON.stringify([renamed.words, renamed.problems, renamed.goods]);
      expect(text).not.toMatch(new RegExp(`\\b(${one}|${many})\\b`, 'i'));
      expect(text).toContain('bricks');
      expect(renamed.words.steps).toEqual(theme.words.steps);
    }
  });
});
