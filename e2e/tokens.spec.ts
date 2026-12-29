import { TransactionBuilder } from '@stellar/stellar-sdk/base';
import { expect, test, type Page } from '@playwright/test';
import { enter, FRIENDS, LIBRARY, PIN, standIn, TWINS } from './ledger.ts';

const peek = async (page: Page) => {
  await page.getByRole('button', { name: 'Look underneath' }).last().click();
  await page.locator('dialog input').fill(PIN);
  await page.locator('dialog .main').click();
  await page.locator('dialog').waitFor({ state: 'detached' });
};
const read = (xdr: string) =>
  TransactionBuilder.fromXDR(xdr, 'Test SDF Network ; September 2015').operations;
const open = (page: Page) => page.locator('.manage').click();
const stock = (page: Page) => page.locator('.stock li').allInnerTexts();

test('a new token is looked up, compared, named and added once', async ({ page, context }) => {
  const ledger = await standIn(context);
  await enter(page);
  await open(page);
  const form = page.locator('form.add');
  await form.locator('.main').click();
  await expect(form.locator('.error')).toBeVisible();
  await form.locator('input').first().fill('AQUA');
  await form.locator('input').last().fill(FRIENDS[0]);
  await form.locator('.main').click();
  // Nothing real shows, and it can't be added, before someone looks underneath.
  await expect(page.locator('.first')).not.toContainText('AQUA');
  await expect(page.locator('.first input')).toHaveCount(0);
  await peek(page);
  const found = page.locator('.first');
  await expect(found).toContainText('AQUA');
  await expect(found).toContainText('41,200');
  await expect(found).toContainText('can freeze what you hold, and can take it back from you');
  await expect(found.locator('.address')).toHaveText(
    new RegExp(FRIENDS[0].match(/.{4}/g)!.join('\\s*')),
  );
  await found.locator('.main').click();
  await expect(found).not.toContainText('AQUA');
  await found.getByLabel('A name of your own').check();
  await found.locator('.field input:not([type=radio])').first().fill('roof tiles');
  await found.locator('.code input').fill(PIN);
  ledger.adding = { code: 'AQUA', issuer: FRIENDS[0] };
  await found.locator('.code .main').dblclick();
  await expect(page.locator('main')).toContainText('There is room for it now');
  expect(ledger.submitted).toHaveLength(1);
  expect(read(ledger.submitted[0]!)).toMatchObject([
    { type: 'changeTrust', line: { code: 'AQUA', issuer: FRIENDS[0] } },
  ]);
  await expect(page.locator('.stores')).toContainText('0 roof tiles');
});

test('a lookalike is called out, and two of them never read the same', async ({
  page,
  context,
}) => {
  await standIn(context);
  await enter(page);
  const names = (await stock(page)).map((text) => text.replace(/[\d.,\s]+/, ''));
  expect(names).toHaveLength(5);
  expect(new Set(names).size).toBe(5);
  await peek(page);
  await expect(page.locator('.stock')).toContainText('This is not the USDC this app knows');
  for (const issuer of TWINS) await expect(page.locator('.stock')).toContainText(issuer.slice(-5));
});

test('any token can be renamed, and the name is kept', async ({ page, context }) => {
  await standIn(context);
  await enter(page);
  await open(page);
  const row = page.locator('.stores > li').last();
  await row.locator('summary').click();
  await row.getByLabel('A name of your own').check();
  const field = row.locator('.field input:not([type=radio])');
  for (const bad of ['my XLM', '000 bricks', 'logs']) {
    await field.fill(bad);
    await row.getByRole('button', { name: 'Save the name' }).click();
    await expect(row.locator('.error')).toBeVisible();
  }
  await field.fill('bricks');
  await row.getByRole('button', { name: 'Save the name' }).click();
  await expect(row.locator('summary')).toContainText('bricks');
  await page.reload();
  await page.locator('.gate input').fill(PIN);
  await page.locator('.gate .main').click();
  await expect(page.locator('.stock')).toContainText('bricks');
  await expect(page.locator('main')).not.toContainText('nail');
});

test('only an empty token can be removed', async ({ page, context }) => {
  const ledger = await standIn(context);
  await enter(page);
  await open(page);
  const rows = page.locator('.stores > li');
  await rows.nth(2).locator('summary').click();
  await expect(rows.nth(2).getByRole('button', { name: 'Clear the rack' })).toHaveAttribute(
    'aria-disabled',
    'true',
  );
  await rows.nth(3).locator('summary').click();
  await rows.nth(3).getByRole('button', { name: 'Clear the rack' }).click();
  await rows.nth(3).locator('.code input').fill(PIN);
  await rows.nth(3).locator('.code .main').click();
  await expect(page.locator('main')).toContainText('Done.');
  expect(read(ledger.submitted[0]!)).toMatchObject([
    { type: 'changeTrust', line: { issuer: TWINS[1] }, limit: '0.0000000' },
  ]);
});

test('a secret key pasted as an issuer is cleared', async ({ page, context }) => {
  await standIn(context);
  await enter(page);
  await open(page);
  const form = page.locator('form.add');
  await form.locator('input').first().fill('AQUA');
  // Published SEP-5 test key, not anyone's.
  await form
    .locator('input')
    .last()
    .fill('SBGWSG6BTNCKCOB3DIFBGCVMUPQFYPA2G4O34RMTB343OYPXU5DJDVMN');
  await form.locator('.main').click();
  await expect(form.locator('.error')).toBeVisible();
  await expect(form.locator('input').last()).toHaveValue('');
});

for (const scene of ['timber', 'sea', ...LIBRARY] as const)
  test(`${scene}: an amount never breaks in the middle of its digits`, async ({
    page,
    context,
  }) => {
    const ledger = await standIn(context);
    ledger.xlm = '9999.2785810';
    // An even number of goods, so that the long amount shares its row.
    ledger.added.push({ code: 'AQUA', issuer: FRIENDS[0] });
    await enter(page, scene);
    for (const width of [320, 360, 390, 412, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      const broken = await page.locator('.stock li b').evaluateAll((all) =>
        all.flatMap((amount) =>
          [amount.firstChild!, ...amount.querySelectorAll('small')].flatMap((part) => {
            const range = document.createRange();
            range.selectNodeContents(part);
            const tops = [...range.getClientRects()].map(({ top }) => top);
            // Some cards hang a little crooked, so one line is not at exactly one height.
            return Math.max(...tops) - Math.min(...tops) > 8 ? [amount.textContent] : [];
          }),
        ),
      );
      expect.soft(broken, `${width} pixels`).toEqual([]);
    }
  });
