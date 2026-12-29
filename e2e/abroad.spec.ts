import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { checkPage, cutOff } from './check.ts';
import { ABROAD, circleStandIn } from './circle.ts';
import { enter, FRIENDS, LIBRARY, PIN, standIn } from './ledger.ts';

const SCENES = ['timber', 'sea', ...LIBRARY] as const;
const place = (page: Page, at: number) => page.getByRole('navigation').getByRole('button').nth(at);

async function add(page: Page, address: string, where?: string) {
  await place(page, 2).click();
  await page.locator('input.hidden-text').fill(address);
  if (where) await page.locator('form.add select').selectOption(where);
  await page.locator('form.add .main').click();
}

async function write(page: Page, amount: string) {
  await place(page, 0).click();
  await page.locator('.signs button').first().click();
  await page.locator('.pick select').selectOption({ index: 1 });
  await page.locator('.quantity').fill(amount);
  await page.locator('form .main').click();
}

/** Looks underneath, compares the address, and covers it up again. */
async function compare(page: Page) {
  await page.locator('.first .main').click();
  await page.getByRole('dialog').locator('input').fill(PIN);
  await page.getByRole('dialog').getByRole('button', { name: 'Look', exact: true }).click();
  await expect(page.locator('.first .address')).toContainText('Base Sepolia');
  const shown = await page.locator('.first .address').innerText();
  expect(shown.replace(/\s/g, '')).toContain(ABROAD);
  await page.locator('.first .main').click();
  await page.locator('form.code').waitFor();
}

for (const scene of SCENES) {
  test(`${scene}: sending to another chain stays in disguise and is accessible`, async ({
    page,
    context,
  }) => {
    test.slow();
    const ledger = await standIn(context);
    const shipping = await circleStandIn(context);
    await enter(page, scene);
    const check = (where: string) => checkPage(page, `${scene} ${where}`, [ABROAD]);

    await add(page, ABROAD);
    await expect(page.locator('form.add .error')).toHaveCount(1);
    await check('someone abroad, with no place picked');
    await page.locator('form.add select').selectOption('Basford');
    await page.locator('form.add .main').click();
    await expect(page.locator('.people li')).toHaveCount(1);
    await page.locator('.people summary').click();
    await check('someone abroad');

    await write(page, '20.1234567');
    await expect(page.locator('form .error')).toHaveCount(1);
    // No other goods, no crate and no note go along with it.
    await expect(page.locator('form .goods, form .tick')).toHaveCount(0);
    await check('writing it');
    await page.locator('.quantity').fill('20');
    await page.locator('form .main').click();
    await expect(page.locator('.summary')).toContainText('Basford');
    await expect(page.locator('.summary')).toContainText(/\D0\.064 \p{L}+/u);
    await check('reading it back');
    await compare(page);
    await page.locator('form.code input').fill(PIN);
    await page.locator('form.code .main').click();
    await page.locator('.slip.end').waitFor();
    expect(ledger.submitted).toHaveLength(2);
    await check('on its way');
    const news = page.locator('.slip.end .say').last();
    const before = await news.innerText();
    shipping.failed = true;
    await expect(news).not.toHaveText(before, { timeout: 9000 });
    const held = await news.innerText();
    await expect(page.locator('.slip.end a')).toHaveCount(0);
    await check('held up');
    await page.getByRole('button', { name: 'Look underneath' }).first().click();
    await page.getByRole('dialog').locator('input').fill(PIN);
    await page.getByRole('dialog').getByRole('button', { name: 'Look', exact: true }).click();
    await expect(page.locator('.slip.end a')).toHaveAttribute(
      'href',
      /transactionHash=[0-9a-f]{64}$/,
    );
    const { violations } = await new AxeBuilder({ page }).analyze();
    expect.soft(violations, `${scene} how to finish it`).toEqual([]);
    await page.getByRole('button', { name: 'Cover it up' }).first().click();
    shipping.delivered = true;
    // It asks less often now, but at once when someone comes back to the page.
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await expect(news).not.toHaveText(held, { timeout: 9000 });
    await check('delivered');
    const asked = shipping.asked.delivery;
    await page.locator('.slip.end .main').click();
    await page.locator('.stock').waitFor();
    // Nothing is on its way any more, so Circle is left alone.
    await page.waitForTimeout(5500);
    expect(shipping.asked.delivery).toBe(asked);
  });

  for (const width of [320, 768, 1024])
    test(`${scene}: sending to another chain fits in ${width} pixels`, async ({
      page,
      context,
    }) => {
      await standIn(context);
      await circleStandIn(context);
      await enter(page, scene);
      await page.setViewportSize({ width, height: 640 });
      await add(page, ABROAD);
      expect.soft(await cutOff(page), 'someone abroad').toEqual([]);
      await page.locator('form.add select').selectOption('Basford');
      await page.locator('form.add .main').click();
      await page.locator('.people li').waitFor();
      await write(page, '20');
      await page.locator('.summary').waitFor();
      expect.soft(await cutOff(page), 'reading it back').toEqual([]);
      await page.locator('.first .main').click();
      await page.getByRole('dialog').locator('input').fill(PIN);
      await page.getByRole('dialog').getByRole('button', { name: 'Look', exact: true }).click();
      await page.locator('.first .address').waitFor();
      expect.soft(await cutOff(page), 'the real address').toEqual([]);
    });
}

test('a wrong address, a private key and a higher price are all stopped', async ({
  page,
  context,
}) => {
  const ledger = await standIn(context);
  const shipping = await circleStandIn(context);
  await enter(page);
  const input = page.locator('input.hidden-text');
  await add(page, `${ABROAD.slice(0, -1)}e`, 'Basford');
  await expect(page.locator('form.add .error')).toContainText('wrong');
  await expect(input).not.toHaveValue('');
  for (const key of [`0x${'ab'.repeat(32)}`, 'cd'.repeat(32)]) {
    await add(page, key);
    await expect(page.locator('form.add .error')).toContainText('cleared');
    await expect(input).toHaveValue('');
  }
  await add(page, ABROAD.toLowerCase(), 'Basford');
  await expect(page.locator('.people li')).toHaveCount(1);

  await write(page, '1204.5');
  await expect(page.locator('form .error')).toHaveCount(1);
  await page.locator('.quantity').fill('1204.4');
  await page.locator('form .main').click();
  await compare(page);
  shipping.fee = 64_010;
  await page.locator('form.code input').fill(PIN);
  await page.locator('form.code .main').click();
  await expect(page.locator('.say[role=alert]').first()).toContainText('Shipping went up');
  expect(ledger.submitted).toEqual([]);
  // The new price is on screen. It may move a little while someone reads it.
  await expect(page.locator('.summary')).toContainText(/\D0\.068 \p{L}+/u);
  shipping.fee = 66_000;
  await page.locator('form.code input').fill(PIN);
  await page.locator('form.code .main').click();
  await page.locator('.slip.end.fine').waitFor();
  expect(ledger.submitted).toHaveLength(2);
});

test('nobody abroad can be paid from the van, and normal payments work as before', async ({
  page,
  context,
}) => {
  const ledger = await standIn(context);
  const shipping = await circleStandIn(context);
  await enter(page);
  await add(page, ABROAD, 'Basford');
  await add(page, FRIENDS[0]);
  await expect(page.locator('.people li')).toHaveCount(2);
  await place(page, 0).click();
  await page.locator('.signs button').first().click();
  const pick = page.locator('.pick select');
  const ids = await pick
    .locator('option')
    .evaluateAll((all) => all.map((one) => (one as HTMLOptionElement).value));
  await pick.selectOption(ids.find((id) => id.startsWith('6:'))!);
  await expect(page.locator('.tick')).toHaveCount(0);
  // Back to someone on Stellar: the crate and the note are there again.
  await pick.selectOption(FRIENDS[0]);
  await expect(page.locator('.tick')).toHaveCount(1);
  await expect(page.locator('.tick input')).not.toBeChecked();
  await page.locator('.quantity').fill('3');
  await page.locator('form .main').click();
  await expect(page.locator('.summary')).not.toContainText('Shipping');
  expect(shipping.asked.price).toBe(0);
  expect(ledger.submitted).toEqual([]);
});
