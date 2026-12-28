import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { enter, PIN, standIn } from './ledger.ts';

const nav = (page: Page, index: number) =>
  page.getByRole('navigation').getByRole('button').nth(index).click();

test('someone who paid can be saved from the day book', async ({ page, context }) => {
  await standIn(context);
  await enter(page);
  const keep = page.locator('.log .keep');
  // Three people in seven lines. Each is offered once, on their newest line.
  await expect(keep).toHaveCount(3);
  const line = page.locator('.log li').first();
  const name = await line.locator('.who').innerText();
  await line.getByRole('button', { name: `Write down ${name}` }).click();
  await expect(keep).toHaveCount(2);
  await expect(page.getByText(`${name} is written down.`)).toBeVisible();
  await expect(page.locator('#history')).toBeFocused();
  await nav(page, 2);
  await expect(page.locator('.people li')).toHaveCount(1);
  await expect(page.locator('.people li')).toContainText(name);
  // Paying them still starts with a look at the real address.
  await nav(page, 0);
  await page.locator('.signs button').first().click();
  await page.locator('select').selectOption({ label: name });
  await page.locator('.quantity').fill('1');
  await page.locator('form .main').click();
  await expect(page.locator('.first')).toBeVisible();
});

test('a contract that paid is not offered as a person', async ({ page, context }) => {
  await standIn(context);
  await context.route('**/accounts/*/operations?**', (route) =>
    route.fulfill({
      headers: { 'access-control-allow-origin': '*' },
      json: {
        _embedded: {
          records: [
            {
              id: '9',
              type: 'invoke_host_function',
              transaction_hash: '9'.padStart(64, '0'),
              transaction_successful: true,
              created_at: new Date().toISOString(),
              asset_balance_changes: [
                {
                  asset_type: 'native',
                  type: 'transfer',
                  from: 'CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC',
                  to: new URL(route.request().url()).pathname.split('/')[2],
                  amount: '5.0000000',
                },
              ],
            },
          ],
        },
      },
    }),
  );
  await enter(page);
  await expect(page.locator('.log li')).toHaveCount(1);
  await expect(page.locator('.log .keep')).toHaveCount(0);
});

test('the practice customer is added once', async ({ page, context }) => {
  await standIn(context);
  await enter(page);
  await nav(page, 2);
  await page.getByRole('button', { name: 'Add a practice customer' }).click();
  await expect(page.locator('.people li')).toContainText('Practice Pal');
  await expect(page.locator('.practice')).toHaveCount(0);
  await expect(page.locator('h1')).toBeFocused();
});

for (const [what, body] of [
  ['no address', '{ "address": null }'],
  ['a bad address', '{ "address": "GABC" }'],
  ['a broken file', '<html>'],
] as const)
  test(`no practice customer with ${what}`, async ({ page, context }) => {
    await standIn(context);
    await context.route('**/practice.json', (route) => route.fulfill({ body }));
    await enter(page);
    const answer = page.waitForResponse('**/practice.json');
    await nav(page, 2);
    await answer;
    await page.locator('form.add').waitFor();
    await expect(page.locator('.practice')).toHaveCount(0);
  });

test('names come back on a new device from the file', async ({ page, context, browser }) => {
  await standIn(context);
  await enter(page);
  await nav(page, 2);
  await page.getByRole('button', { name: 'Add a practice customer' }).click();
  await page.locator('.people summary').click();
  await page.locator('.people input').fill('Ada from church');
  await page.locator('.people').getByRole('button', { name: 'Save the name' }).click();
  await expect(page.locator('.people summary')).toContainText('Ada from church');
  await nav(page, 3);
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Make a spare copy' }).click(),
  ]);
  expect(download.suggestedFilename()).toMatch(/^notebook-\d{4}-\d\d-\d\d\.json$/);
  const text = await readFile(await download.path(), 'utf8');
  expect(text).not.toContain('Ada');
  await expect(page.getByText('The spare copy is in your downloads.')).toBeVisible();

  const fresh = await browser.newContext();
  await standIn(fresh);
  const other = await fresh.newPage();
  await enter(other);
  await nav(other, 3);
  const pick = async (contents: string) => {
    const [chooser] = await Promise.all([
      other.waitForEvent('filechooser'),
      other.getByRole('button', { name: 'Use a spare copy' }).click(),
    ]);
    await chooser.setFiles({
      name: 'notebook.json',
      mimeType: 'application/json',
      buffer: Buffer.from(contents),
    });
  };
  await pick(text.replace('"data":"', '"data":"AAAA'));
  await expect(other.getByRole('alert').filter({ hasText: 'damaged' })).toBeVisible();
  await pick(text);
  await expect(other.getByText('The names are back on the board.')).toBeVisible();
  await expect(other.getByText('damaged')).toHaveCount(0);
  await nav(other, 2);
  await expect(other.locator('.people summary')).toContainText('Ada from church');
  // The names are really saved, not only on show.
  await other.reload();
  await other.locator('.gate input').fill(PIN);
  await other.locator('.gate .main').click();
  await nav(other, 2);
  await expect(other.locator('.people summary')).toContainText('Ada from church');
  await fresh.close();
});

test('after one spare copy, new names go into the file by themselves', async ({
  page,
  context,
}) => {
  await standIn(context);
  // The browser's private storage hands out the same kind of file, without a window to click.
  await context.addInitScript(() =>
    Object.defineProperty(window, 'showSaveFilePicker', {
      value: async () =>
        (await navigator.storage.getDirectory()).getFileHandle('notebook.json', { create: true }),
    }),
  );
  const file = () =>
    page.evaluate(async () => {
      const folder = await navigator.storage.getDirectory();
      const read = async () =>
        (await (await folder.getFileHandle('notebook.json')).getFile()).text();
      // Reading fails if the wallet saves at that very moment, so read again.
      return read().catch(read);
    });
  await enter(page);
  const pet = page.locator('.pet');
  await page.locator('.keep').first().click();
  await pet.getByRole('button', { name: 'Make a spare copy' }).click();
  await expect(pet).toContainText('New names go into it by themselves.');
  const first = await file();
  expect(first).toContain('"v":1');
  await page.locator('.keep').first().click();
  await expect.poll(file).not.toBe(first);
  await expect(pet).not.toContainText('notebook');
  // Still so after coming back another day.
  await page.reload();
  await page.locator('input[type=password]').fill(PIN);
  await page.getByRole('button', { name: 'Open the gate' }).click();
  const second = await file();
  await page.locator('.keep').first().click();
  await expect.poll(file).not.toBe(second);
  await expect(pet).toContainText('The dog is asleep.');
});
