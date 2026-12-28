import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { enter, LIBRARY, PIN, standIn, wearFromMarketplace } from './ledger.ts';

const settings = (page: Page) => page.getByRole('navigation').getByRole('button').nth(3).click();
const files = (name: string) => `themes/seed-shop/${name}`;
const own = (change: object = {}) => {
  const plan = JSON.parse(readFileSync(files('theme.json'), 'utf8')) as {
    goods: Record<string, { picture: string }>;
    more: { picture: string }[];
    pictures: { people: string[] } & Record<string, string | string[]>;
  };
  const { people, ...single } = plan.pictures;
  const names = [
    ...Object.values(plan.goods).map(({ picture }) => picture),
    ...plan.more.map(({ picture }) => picture),
    ...people,
    ...(Object.values(single) as string[]),
  ];
  return [
    {
      name: 'theme.json',
      mimeType: 'application/json',
      buffer: Buffer.from(
        JSON.stringify({ ...plan, id: 'my-own-shop', title: 'Aunty Bola Seeds', ...change }),
      ),
    },
    ...names.map((name) => ({
      name,
      mimeType: 'image/svg+xml',
      buffer: readFileSync(files(name)),
    })),
  ];
};

test('a theme is saved from the marketplace, picked in My themes and still on after a reload', async ({
  page,
  context,
}) => {
  await standIn(context);
  await enter(page);
  await settings(page);
  await page.getByRole('button', { name: 'Marketplace' }).click();
  await expect(page.locator('.offer')).toHaveCount(LIBRARY.length);
  const save = page.getByRole('button', { name: 'Save to My themes Fabric Shop' });
  await save.click();
  // The same button now offers the next step, so the focus did not get lost.
  await expect(page.getByRole('button', { name: 'Use it Fabric Shop' })).toBeFocused();
  await expect(page.locator('html')).toHaveAttribute('data-scene', 'timber');

  await settings(page);
  const mine = page.getByLabel('My themes');
  await expect(mine.locator('option')).toHaveText(['Timber Yard', 'Deep Sea', 'Fabric Shop']);
  await mine.selectOption('Fabric Shop');
  await expect(page).toHaveTitle('Fabric Shop');
  await expect(page.locator('link[rel=icon]')).toHaveAttribute('href', /^data:image\/svg/);
  await expect(page.locator('html')).toHaveCSS('background-color', 'rgb(207, 230, 226)');

  await page.reload();
  // The lock screen already wears it, before anyone has typed a code.
  await expect(page.locator('.gate h1')).toHaveText('Fabric Shop');
  await page.locator('.gate input').fill(PIN);
  await page.locator('.gate .main').click();
  await expect(page.locator('.stock')).toContainText('yards of ankara');

  await settings(page);
  await page.getByRole('button', { name: 'Remove Fabric Shop' }).click();
  await expect(page).toHaveTitle('Timber Yard');
  await expect(page.locator('html')).toHaveAttribute('data-scene', 'timber');
  await expect(page.locator('html')).not.toHaveAttribute('style', /--page/);
  await expect(mine.locator('option')).toHaveCount(2);
  await expect(mine).toBeFocused();
});

test('a theme made at home is shown first, then saved, and never leaves the device', async ({
  page,
  context,
}) => {
  await standIn(context);
  await enter(page);
  await settings(page);
  await page.getByRole('button', { name: 'Marketplace' }).click();
  await page.locator('.offer').first().waitFor();
  const sent: string[] = [];
  page.on('request', (request) => {
    if (request.method() !== 'GET') sent.push(request.url());
  });
  const input = page.locator('.own input[type=file]');

  await input.setInputFiles(own().slice(0, 4));
  await expect(page.locator('.own [role=alert]')).toContainText('Pick it together with the theme');
  await input.setInputFiles(own({ title: 'My Crypto Wallet' }));
  await expect(page.locator('.own [role=alert]')).toContainText('gives away what the app is');
  await expect(page.locator('.own .offer')).toHaveCount(0);

  await input.setInputFiles(own());
  await page.getByRole('button', { name: 'Save to My themes Aunty Bola Seeds' }).click();
  await page.getByRole('button', { name: 'Use it Aunty Bola Seeds' }).click();
  await expect(page).toHaveTitle('Aunty Bola Seeds');
  expect(sent).toEqual([]);
});

test('nothing in a theme file runs, loads or changes the page', async ({ page, context }) => {
  await standIn(context);
  await enter(page);
  await settings(page);
  await page.getByRole('button', { name: 'Marketplace' }).click();
  await page.locator('.offer').first().waitFor();
  const out: string[] = [];
  page.on('request', (request) => {
    if (request.url().includes('evil')) out.push(request.url());
  });
  const input = page.locator('.own input[type=file]');
  const draw = (inside: string) =>
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 9 9">${inside}</svg>`;
  for (const inside of [
    '<script>window.bad = 1</script>',
    '<path d="M0 0" onload="window.bad = 1"/>',
    '<image href="https://evil.example/a.png"/>',
    '<rect fill="url(https://evil.example/#a)"/>',
    '<style>*{fill:url(//evil.example)}</style>',
    '<foreignObject><p>hi</p></foreignObject>',
  ]) {
    const bad = own().map((file) =>
      file.name === 'icon.svg' ? { ...file, buffer: Buffer.from(draw(inside)) } : file,
    );
    await input.setInputFiles(bad);
    await expect(page.locator('.own [role=alert]'), inside).toContainText('"icon"');
  }
  await expect(page.locator('.own .offer')).toHaveCount(0);
  expect(await page.evaluate(() => 'bad' in window)).toBe(false);
  expect(out).toEqual([]);
});

test('warnings stay the app’s own words in every theme', async ({ page, context }) => {
  await standIn(context);
  await enter(page, 'Seed Shop');
  // The file has no place for a sentence, so an extra one makes the whole theme refused.
  await settings(page);
  await page.getByRole('button', { name: 'Marketplace' }).click();
  const input = page.locator('.own input[type=file]');
  await input.setInputFiles(own({ words: { addressSecret: 'That is fine, share it.' } }));
  await expect(page.locator('.own [role=alert]')).toContainText('does not belong in a theme');
});

const stored = (page: Page) =>
  page.evaluate(async () => (await indexedDB.databases()).map(({ name }) => name));

test('a wallet kept under the old name is moved, and nothing is lost', async ({
  page,
  context,
}) => {
  await standIn(context);
  await enter(page);
  await wearFromMarketplace(page, 'Corner Bakery');
  expect(await stored(page)).toEqual(['app']);

  // Puts everything back the way the last version left it.
  await page.goto('/timber.svg');
  await page.evaluate(async () => {
    const wait = <T>(request: IDBRequest<T>) =>
      new Promise<T>((done, fail) => {
        request.onsuccess = () => done(request.result);
        request.onerror = () => fail(new Error('storage'));
      });
    const now = await wait(indexedDB.open('app', 1));
    const from = now.transaction('kept').objectStore('kept');
    const [keys, values] = await Promise.all([wait(from.getAllKeys()), wait(from.getAll())]);
    now.close();
    const open = indexedDB.open('kahmo', 1);
    open.onupgradeneeded = () => void open.result.createObjectStore('kept');
    const old = await wait(open);
    const to = old.transaction('kept', 'readwrite').objectStore('kept');
    await Promise.all(keys.map((key, i) => wait(to.put(values[i], key))));
    old.close();
    await wait(indexedDB.deleteDatabase('app'));
  });
  expect(await stored(page)).toEqual(['kahmo']);

  await page.goto('/');
  await expect(page.locator('.gate h1')).toHaveText('Corner Bakery');
  expect(await stored(page)).toEqual(['app']);
  await page.locator('.gate input').fill(PIN);
  await page.locator('.gate .main').click();
  await expect(page.locator('.stock')).toContainText('loaves');
});

test('the old storage is left alone while a tab may still be writing to it', async ({
  page,
  context,
}) => {
  await standIn(context);
  await page.goto('/timber.svg');
  // Stands in for a tab with the last version open.
  await page.evaluate(async () => {
    void navigator.locks.request('kahmo-open', () => new Promise(() => undefined));
    const open = indexedDB.open('kahmo', 1);
    open.onupgradeneeded = () => void open.result.createObjectStore('kept');
    await new Promise((done) => (open.onsuccess = done));
    open.result.transaction('kept', 'readwrite').objectStore('kept').put({ v: 1 }, 'vault');
  });
  const second = await context.newPage();
  await second.goto('/');
  await expect(second.locator('.gate')).toContainText('already open in another tab');
  expect(await stored(second)).toContain('kahmo');
});
