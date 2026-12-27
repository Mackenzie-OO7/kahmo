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
