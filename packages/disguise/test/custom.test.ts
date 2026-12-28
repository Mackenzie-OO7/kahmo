import { readdirSync, readFileSync } from 'node:fs';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  BadTheme,
  contrast,
  CORNERS,
  dressUp,
  findLeaks,
  FONT_PAIRS,
  LARGEST_THEME,
  readSkin,
  spareGoods,
  STOCKS,
  themes,
  type Theme,
} from '../src/index.ts';

const root = new URL('../../../themes/', import.meta.url);
const ids = readdirSync(root, { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map(({ name }) => name);

type Loose = Record<string, unknown>;
interface File extends Loose {
  files: Record<string, unknown>;
  labels: Loose;
  nouns: Loose;
  colours: Loose;
  goods: Record<string, Loose>;
  more: Loose[];
  pictures: Loose;
}

function load(id: string): File {
  const folder = new URL(`${id}/`, root);
  const files = Object.fromEntries(
    readdirSync(folder)
      .filter((name) => name.endsWith('.svg'))
      .map((name) => [name, readFileSync(new URL(name, folder), 'utf8')]),
  );
  const plan = JSON.parse(readFileSync(new URL('theme.json', folder), 'utf8')) as Loose;
  return { ...plan, files } as File;
}

const strings = (value: unknown): string[] =>
  typeof value === 'string'
    ? [value]
    : typeof value === 'object' && value !== null
      ? Object.values(value).flatMap(strings)
      : [];
const keys = (value: unknown, at = ''): string[] =>
  typeof value === 'object' && value !== null
    ? Object.entries(value).flatMap(([key, inside]) => [
        `${at}${key}`,
        ...keys(inside, `${at}${key}.`),
      ])
    : [];

/** What `change` does to a good theme, as the reason it is refused. Null when it is fine. */
function refused(change: (file: File) => void): string | null {
  const file = load('corner-bakery');
  change(file);
  try {
    readSkin(file);
    return null;
  } catch (error) {
    if (error instanceof BadTheme) return error.message;
    throw error;
  }
}

describe('the themes in the library', () => {
  it.each(ids)('%s passes every check and says nothing about money', (id) => {
    const skin = readSkin(load(id));
    expect(skin.id).toBe(id);
    const { id: _id, ...said } = dressUp(skin);
    for (const text of [skin.title, skin.about, skin.by, ...strings(said)]) {
      expect(findLeaks(text), text).toEqual([]);
      expect(text).not.toMatch(/[\u2013\u2014!]|undefined|^$/);
    }
  });

  it.each(ids)('%s has a picture for everything, and uses every file it brings', (id) => {
    const file = load(id);
    const used = new Set(strings([file.goods, file.more, file.pictures]));
    expect(Object.keys(file.files).filter((name) => !used.has(name))).toEqual([]);
  });

  it.each(ids)('%s has every sentence the app can say', (id) => {
    const shape = (theme: Theme) => keys([theme.words, theme.problems, theme.actions]).sort();
    expect(shape(dressUp(readSkin(load(id))))).toEqual(shape(themes.timber));
  });
});

describe('the written standard', () => {
  it('names every field, label, noun, action and colour, and nothing the app does not know', () => {
    const text = readFileSync(new URL('README.md', root), 'utf8');
    const { files: _files, id: _id, ...plan } = load('corner-bakery');
    const { labels, nouns, colours, actions, goods, pictures } = plan;
    for (const part of [plan, labels, nouns, colours, actions as Loose, goods, pictures])
      for (const name of Object.keys(part)) expect(text).toContain(`\`${name}\``);
    for (const choice of [...FONT_PAIRS, ...STOCKS, ...CORNERS])
      expect(text).toContain(`\`${choice}\``);
    const [, table] = /### Nouns\n([\s\S]*?)\n### /.exec(text)!;
    const listed = [...table!.matchAll(/^\| `(\w+)`/gm)].map(([, name]) => name);
    expect(listed).toEqual(Object.keys(nouns));
  });
});

describe('a theme file', () => {
  it('can not reword a sentence, or bring anything the app does not know', () => {
    expect(refused((file) => (file['words'] = { matches: 'Yes' }))).toContain('does not belong');
    expect(refused((file) => (file['problems'] = {}))).toContain('does not belong');
    expect(refused((file) => (file['css'] = 'body{}'))).toContain('does not belong');
    expect(refused((file) => (file.labels['matches'] = 'Yes'))).toContain('does not belong');
    expect(refused((file) => (file.colours['glow'] = '#ffffff'))).toContain('does not belong');
  });

  it('keeps the warnings that protect people, whatever its words are', () => {
    const { words, problems } = dressUp(readSkin(load('seed-shop')));
    expect(words.firstTime).toContain('Look underneath and check');
    expect(words.crate.strangersHelp).toContain('never give anyone your gate code');
    expect(problems.waiting).toContain('Do not send it again');
    expect(problems.addressSecret).toContain('Never share it');
    expect(words.onlyPublic).toContain('anyone outside can see it');
  });

  it.each([
    ['Crypto Shop', 'gives away'],
    ['USDC Corner', 'gives away'],
    ['Visit shop.com', 'link'],
    ['<b>Shop</b>', 'letters, numbers'],
    ['Shop\u202Epohs', 'letters, numbers'],
    ['Sh\u200Bop', 'letters, numbers'],
    ['A'.repeat(25), 'too long'],
    ['   ', 'empty'],
    [7, 'missing'],
  ])('is refused with the title %j', (title, why) => {
    expect(refused((file) => (file['title'] = title))).toContain(why);
  });

  it.each(['timber', 'sea', 'real', '../x', 'Bakery', 'ab', '__proto__', ''])(
    'is refused with the id %j',
    (id) => expect(refused((file) => (file['id'] = id))).toContain('"id"'),
  );

  it('is refused when text would be hard to read', () => {
    expect(refused((file) => (file.colours['ink'] = '#c0d0d4'))).toContain('too hard to see');
    expect(refused((file) => (file.colours['line'] = '#dceaee'))).toContain('too hard to see');
    expect(refused((file) => (file.colours['page'] = 'red;}'))).toContain('has to look like');
    expect(contrast('#000000', '#ffffff')).toBeCloseTo(21);
  });

  it('is refused when two goods read the same, because tokens could be mixed up', () => {
    const same = (file: File) =>
      Object.assign(file.goods['second']!, { one: 'loaf', many: 'loaf' });
    expect(refused(same)).toContain('both called');
    expect(refused((file) => Object.assign(file.more[0]!, { many: 'large bagels' }))).toContain(
      'both called',
    );
    expect(refused((file) => (file.goods['main']!['many'] = '000 loaves'))).toContain('letters');
  });

  const svg = (inside: string) =>
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 9 9">${inside}</svg>`;
  it.each([
    svg('<script>1</script>'),
    svg('<g onload="x()"/>'),
    svg('<g OnLoad = "x()"/>'),
    svg('<a href="#x"><path d="M0 0"/></a>'),
    svg('<image href="https://a.example/b.png"/>'),
    svg('<use href="#a"/>'),
    svg('<style>path{}</style>'),
    svg('<path style="fill:red" d="M0 0"/>'),
    svg('<rect fill="url(https://a.example/#b)"/>'),
    svg(`<rect fill="'url(//a.example/#b)"/>`),
    svg('<rect fill="u&#114;l(//a.example)"/>'),
    svg('<animate attributeName="x"/>'),
    svg('<foreignObject><p>hi</p></foreignObject>'),
    svg('<![CDATA[<script>1</script>]]>'),
    svg('<path d="M0 0"'),
    '<!DOCTYPE svg [<!ENTITY a "b">]>' + svg('<path d="&a;"/>'),
    '<html><svg viewBox="0 0 1 1"></svg></html>',
    '<svg viewBox="0 0 9 9" xmlns="http://a.example"></svg>',
    '<svg></svg>',
    'data:text/html;base64,PGI+',
    'https://a.example/b.svg',
  ])('is refused with the picture %j', (picture) => {
    expect(refused((file) => (file.files['icon.svg'] = picture))).toContain('"icon"');
  });

  it('may have pictures with the usual shapes, or small photos', () => {
    const good = svg(
      `<defs><linearGradient id="a"><stop offset='1' stop-color="#fff"/></linearGradient></defs>
       <!-- a note --><rect fill="url(#a)" width="9" height="9"/>`,
    );
    expect(refused((file) => (file.files['icon.svg'] = good))).toBeNull();
    expect(
      refused((file) => (file.files['icon.svg'] = 'data:image/png;base64,iVBORw0=')),
    ).toBeNull();
    const big = svg(`<path d="${'M0 0'.repeat(60_000)}"/>`);
    expect(refused((file) => (file.files['icon.svg'] = big))).toContain('too big');
  });

  it('names the file that is missing', () => {
    expect(refused((file) => delete file.files['loaf.svg'])).toContain('loaf.svg');
    expect(refused((file) => (file.pictures['icon'] = 'constructor'))).toContain('constructor');
  });

  it('checks a hostile picture in no time', () => {
    const nasty = svg(`<g ${'a = "x" '.repeat(20_000)}`);
    const spaces = svg(`<g${' '.repeat(190_000)}<`);
    const began = performance.now();
    expect(refused((file) => (file.files['icon.svg'] = nasty))).not.toBeNull();
    expect(refused((file) => (file.files['icon.svg'] = spaces))).not.toBeNull();
    expect(performance.now() - began).toBeLessThan(2000);
    expect(LARGEST_THEME).toBeLessThan(2_000_000);
  });

  it('never breaks the app, whatever is in it', async () => {
    await fc.assert(
      fc.property(fc.anything(), fc.constantFrom(...keys(load('seed-shop'))), (junk, path) => {
        const file = load('seed-shop');
        const steps = path.split(/\.(?!svg)/);
        let at = file as Loose;
        for (const step of steps.slice(0, -1)) at = at[step] as Loose;
        at[steps.at(-1)!] = junk;
        try {
          expect(findLeaks(strings(dressUp(readSkin(file))).join('\n'))).toEqual([]);
        } catch (error) {
          expect(error).toBeInstanceOf(BadTheme);
        }
      }),
      { numRuns: 300 },
    );
    await fc.assert(
      fc.property(fc.anything(), (junk) => {
        expect(() => readSkin(junk)).toThrow(BadTheme);
      }),
    );
  });

  it('gives spare goods their own names for as many tokens as anyone holds', () => {
    const theme = dressUp(readSkin(load('fabric-shop')));
    const names = Array.from({ length: 60 }, (_, slot) => spareGoods(theme, slot).many);
    expect(new Set(names).size).toBe(60);
  });
});
