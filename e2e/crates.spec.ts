import AxeBuilder from '@axe-core/playwright';
import { TransactionBuilder } from '@stellar/stellar-sdk/base';
import { expect, test, type Page } from '@playwright/test';
import { findLeaks } from '@kahmo/disguise';
import { crate, enter, FRIENDS, ME, PIN, standIn, USDC } from './ledger.ts';

const read = (xdr: string) => TransactionBuilder.fromXDR(xdr, 'Test SDF Network ; September 2015');
const checkPage = async (page: Page, where: string) => {
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'])
    .analyze();
  expect
    .soft(
      violations.map(({ id, nodes }) => `${id} ${nodes[0]?.html}`),
      where,
    )
    .toEqual([]);
  const text = await page.locator('body').innerText();
  expect.soft(findLeaks(text, [ME, ...FRIENDS]), where).toEqual([]);
  const wide = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  expect.soft(wide, where).toBeLessThanOrEqual(0);
};

async function rub(page: Page) {
  const box = (await page.locator('.scratch canvas').boundingBox())!;
  await page.mouse.move(box.x + 10, box.y + 20);
  await page.mouse.down();
  for (let row = 0; row < 6; row++) {
    const y = box.y + 20 + (row * (box.height - 40)) / 5;
    await page.mouse.move(box.x + (row % 2 ? 10 : box.width - 10), y, { steps: 8 });
    if ((await page.locator('.scratch canvas').count()) === 0) break;
  }
  await page.mouse.up();
}

for (const [scene, inside, kept] of [
  ['timber', 'Inside: 20 logs', 'It is in the racks: 20 logs'],
  ['sea', 'Inside: 20 pearls', 'It is on the sea bed: 20 pearls'],
] as const)
  test(`${scene}: a crate from a friend is scratched open and kept`, async ({ page, context }) => {
    const ledger = await standIn(context);
    const one = crate(1, FRIENDS[0], ME, `USDC:${USDC}`, '20.0000000');
    ledger.crates = [one];
    await enter(page, scene);
    // Nobody saved them yet, so it waits behind a warning.
    const list = page.locator('.crates');
    await expect(list.locator('details')).toBeVisible();
    await expect(list.getByRole('button')).toBeHidden();
    await list.locator('summary').click();
    await checkPage(page, 'strangers');
    await page.locator('.keep').first().click();
    await expect(list.locator('details')).toHaveCount(0);
    await checkPage(page, 'home');
    await list.getByRole('button').click();

    const hidden = page.locator('.scratch .inside');
    await expect(hidden).toHaveAttribute('aria-hidden', 'true');
    await expect(page.locator('.result')).toHaveText('');
    await expect(page.getByText(inside)).toHaveCount(0);
    await checkPage(page, 'covered');
    await rub(page);
    await expect(page.getByText(inside)).toBeVisible();
    await expect(page.locator('.scratch canvas')).toHaveCount(0);
    await checkPage(page, 'open');

    await page.locator('.code input').fill(PIN);
    await page.locator('.code .main').click();
    await expect(page.getByText(kept)).toBeVisible();
    expect(ledger.submitted).toHaveLength(1);
    expect(read(ledger.submitted[0]!).operations).toMatchObject([
      { type: 'claimClaimableBalance', balanceId: one.id },
    ]);
    // It is off the ledger now, and the page still says how it went.
    ledger.crates = [];
    await expect(page.locator('.code')).toHaveCount(0);
    await page.getByRole('button', { name: 'Back' }).click();
    await page.locator('.quiet button').click();
    await expect(page.locator('.crates')).toHaveCount(0);
  });

test('a crate can be opened without scratching, and a missing one signs nothing', async ({
  page,
  context,
}) => {
  const ledger = await standIn(context);
  ledger.crates = [crate(1, FRIENDS[0], ME, 'native', '3.0000000')];
  // The narrowest page the guidelines ask for.
  await page.setViewportSize({ width: 320, height: 640 });
  await enter(page);
  await page.locator('.crates summary').click();
  await checkPage(page, 'narrow list');
  await page.locator('.crates button').press('Enter');
  await page.getByRole('button', { name: 'Lift the lid instead' }).press('Enter');
  await expect(page.getByText('Inside: 3 nails')).toBeVisible();
  await expect(page.locator('.result')).toBeFocused();
  await checkPage(page, 'narrow and open');
  ledger.crates = [];
  await page.locator('.code input').fill(PIN);
  await page.locator('.code .main').click();
  await expect(page.locator('.code .error')).toHaveText('That crate is not at the gate any more.');
  expect(ledger.submitted).toEqual([]);
});

test('goods without a rack lead to making room, with nothing to copy', async ({
  page,
  context,
}) => {
  const ledger = await standIn(context);
  ledger.crates = [crate(1, FRIENDS[0], ME, `TILE:${FRIENDS[0]}`, '3.0000000')];
  await enter(page);
  await page.locator('.crates summary').click();
  await page.locator('.crates button').click();
  await page.getByRole('button', { name: 'Lift the lid instead' }).click();
  await expect(page.locator('.code')).toHaveCount(0);
  await page.getByRole('button', { name: 'Make room' }).click();
  await page.getByRole('button', { name: 'Find it' }).click();
  await expect(page.getByText('It was found.')).toBeVisible();
  await checkPage(page, 'make room');
  await page.locator('.first').getByRole('button', { name: 'Back' }).click();
  await page
    .locator('.page > .buttons, .buttons')
    .getByRole('button', { name: 'Back' })
    .last()
    .click();
  await expect(page.locator('.scratch')).toBeVisible();
});

test('a crate is sent, with a week for the receiver', async ({ page, context }) => {
  const ledger = await standIn(context);
  await enter(page);
  await page.locator('.keep').first().click();
  await page.locator('.signs button').first().click();
  await page.locator('select').selectOption({ index: 1 });
  await page.locator('.quantity').fill('20');
  await page.getByRole('checkbox', { name: 'Seal it in a crate' }).check();
  await checkPage(page, 'docket');
  await page.locator('form .main').click();
  await page.locator('.first button').click();
  await page.locator('dialog input').fill(PIN);
  await page.locator('dialog .main').click();
  await page.locator('.first .main').click();
  await checkPage(page, 'review');
  await page.locator('.code input').fill(PIN);
  await page.locator('.code .main').click();
  await expect(page.locator('h1')).toHaveText('Left at their gate');
  const [operation] = read(ledger.submitted[0]!).operations;
  expect(operation).toMatchObject({
    type: 'createClaimableBalance',
    amount: '20.0000000',
    asset: { code: 'USDC', issuer: USDC },
    claimants: [{ destination: FRIENDS[0] }, { destination: ME }],
  });
});

test('only a crate that waited a week can be taken back', async ({ page, context }) => {
  const ledger = await standIn(context);
  ledger.crates = [
    crate(1, ME, FRIENDS[0], `USDC:${USDC}`, '20.0000000'),
    crate(2, ME, FRIENDS[1], 'native', '5.0000000', Date.now() - 1000),
  ];
  await enter(page);
  const list = page.locator('.crates li');
  await expect(list).toHaveCount(2);
  await expect(list.first()).toContainText('You can take it back from');
  await expect(list.first().getByRole('button')).toHaveCount(0);
  await checkPage(page, 'own crates');
  await list.last().getByRole('button').click();
  await expect(page.locator('.scratch canvas')).toHaveCount(0);
  await page.locator('.code input').fill(PIN);
  await page.locator('.code .main').click();
  await expect(page.getByText('It is back in the racks: 5 nails')).toBeVisible();
  expect(ledger.submitted).toHaveLength(1);
});

test('a scratch really clears the lid', async ({ page, context }) => {
  const ledger = await standIn(context);
  ledger.crates = [crate(1, FRIENDS[0], ME, 'native', '3.0000000')];
  await enter(page);
  await page.locator('.crates summary').click();
  await page.locator('.crates button').click();
  const lid = page.locator('.scratch canvas');
  // How solid the lid is in its middle, or at its thinnest point, from 0 to 255.
  const solid = (where: 'middle' | 'thinnest') =>
    lid.evaluate((node: HTMLCanvasElement, where) => {
      const { width, height } = node;
      const ctx = node.getContext('2d')!;
      if (where === 'middle') return ctx.getImageData(width / 2, height / 2, 1, 1).data[3];
      const { data } = ctx.getImageData(1, 1, width - 2, height - 2);
      return data.reduce((least, value, i) => (i % 4 === 3 ? Math.min(least, value) : least), 255);
    }, where);
  await expect.poll(() => solid('thinnest')).toBe(255);
  const box = (await lid.boundingBox())!;
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  await page.mouse.move(x - 40, y);
  // Only moving over it does nothing.
  await page.mouse.move(x + 40, y, { steps: 4 });
  expect(await solid('middle')).toBe(255);
  await page.mouse.down();
  await page.mouse.move(x - 40, y, { steps: 4 });
  await page.mouse.up();
  expect(await solid('middle')).toBe(0);
  await expect(page.locator('.result')).toHaveText('');
});

test('a flood of crates from strangers stays small', async ({ page, context }) => {
  const ledger = await standIn(context);
  ledger.crates = Array.from({ length: 150 }, (_, n) =>
    crate(n, FRIENDS[2], ME, `FREE${n}:${FRIENDS[2]}`, '1.0000000'),
  );
  await enter(page);
  await expect(page.locator('.crates summary')).toContainText('(150)');
  await page.locator('.crates summary').click();
  await expect(page.locator('.crates li')).toHaveCount(20);
  await expect(page.locator('.pet')).toContainText('asleep');
});
