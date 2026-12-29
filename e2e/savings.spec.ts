import { expect, test, type Page } from '@playwright/test';
import { checkPage, cutOff } from './check.ts';
import { ABROAD, circleStandIn } from './circle.ts';
import { enter, FRIENDS, LIBRARY, PIN, standIn, type Ledger } from './ledger.ts';

const SCENES = ['timber', 'sea', ...LIBRARY] as const;
const fill = (ledger: Ledger) => {
  ledger.aside.goals.push(
    { id: '90071992547409', target: 50, saved: 12, days: 20, shut: false },
    { id: '18446744073709551615', target: 1200.5, saved: 700.25, days: 90, shut: true },
    { id: '7', target: 5, saved: 5, days: 40, shut: true },
    { id: '8', target: 5, saved: 1, days: -2, shut: true },
  );
  ledger.aside.rule = { percent: 10, pile: 3.5, goal: '90071992547409' };
};
const openSavings = async (page: Page) => {
  await page.locator('.aside .visit').click();
  await page.locator('.rule').waitFor();
};
const inDays = (days: number) =>
  new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);

for (const scene of SCENES) {
  test(`${scene}: what is put aside stays in disguise and is accessible`, async ({
    page,
    context,
  }) => {
    test.slow();
    const ledger = await standIn(context);
    await enter(page, scene);
    const check = (where: string) => checkPage(page, `${scene} ${where}`);
    await openSavings(page);
    await check('nothing put aside');
    await page.locator('form.add').first().locator('.main').click();
    await expect(page.locator('form.add').first().locator('.error')).toHaveCount(2);
    await check('a new goal with mistakes');
    const form = page.locator('form.add').first();
    await form.locator('input').nth(0).fill('New roof');
    await form.locator('input').nth(1).fill('40');
    await form.locator('input[type=date]').fill(inDays(10));
    await form.locator('.tick input').check();
    await form.locator('.main').click();
    await expect(page.locator('.agree .summary')).toContainText('New roof');
    await check('a new goal, read back');
    await page.locator('.rule .quantity').fill('51');
    await page.locator('.rule .main').click();
    await expect(page.locator('.rule .error')).toBeVisible();

    fill(ledger);
    await page.getByRole('navigation').getByRole('button').first().click();
    await openSavings(page);
    await expect(page.locator('.goals > li')).toHaveCount(4);
    for (const row of await page.locator('.goals summary').all()) await row.click();
    await check('four goals and a rule');
    // One is open, one is full and one is late. Only the shut one can't be taken back.
    await expect(page.locator('.goals details > .buttons button')).toHaveCount(3);
    await page.locator('.goals details > .buttons button').first().click();
    await page.locator('.goals .agree').waitFor();
    await check('taking a goal back');
    await page.locator('.rule .danger').waitFor({ state: 'detached' });
    await page.locator('.rule > .buttons button').nth(1).click();
    await check('changing the rule');
    await page.getByRole('navigation').getByRole('button').first().click();
    await expect(page.locator('.aside li')).toHaveCount(5);
    await check('home with things put aside');

    await page.getByRole('navigation').getByRole('button').nth(2).click();
    await page.locator('input.hidden-text').fill(FRIENDS[0]);
    await page.locator('form.add .main').click();
    await expect(page.locator('input.hidden-text')).toHaveValue('');
    await page.getByRole('navigation').getByRole('button').first().click();
    await page.locator('.signs button').first().click();
    await page.locator('select').selectOption({ index: 1 });
    await page.locator('.quantity').fill('20');
    await expect(page.locator('.tick')).toHaveCount(2);
    await check('sending with something put aside');
    await page.locator('form .main').click();
    await page.locator('.first').waitFor();
    await expect(page.locator('.summary')).toContainText(/\D2 \p{L}+/u);
    await check('that, read back');
    expect(ledger.submitted).toEqual([]);
  });

  for (const width of [320, 768, 1024])
    test(`${scene}: savings fit in ${width} pixels`, async ({ page, context }) => {
      fill(await standIn(context));
      await enter(page, scene);
      await page.setViewportSize({ width, height: 640 });
      expect.soft(await cutOff(page), 'home').toEqual([]);
      await openSavings(page);
      for (const row of await page.locator('.goals summary').all()) await row.click();
      await page.locator('.rule > .buttons button').nth(1).click();
      expect.soft(await cutOff(page), 'savings').toEqual([]);
    });
}

/** Writes an order for 20 to someone new on Base. */
const orderAbroad = async (page: Page) => {
  const places = page.getByRole('navigation').getByRole('button');
  await places.nth(2).click();
  await page.locator('input.hidden-text').fill(ABROAD);
  await page.locator('form.add select').selectOption('Basford');
  await page.locator('form.add .main').click();
  await places.first().click();
  await page.locator('.signs button').first().click();
  await page.locator('.pick select').selectOption({ index: 1 });
  await page.locator('.quantity').fill('20');
};
/** Looks at who it is for, and agrees. */
const agree = async (page: Page) => {
  await page.locator('.first .main').click();
  await page.getByRole('dialog').locator('input').fill(PIN);
  await page.getByRole('dialog').getByRole('button', { name: 'Look', exact: true }).click();
  await page.locator('.first .address').waitFor();
  await page.locator('.first .main').click();
  await page.locator('form.code input').fill(PIN);
  await page.locator('form.code .main').click();
};

for (const scene of SCENES)
  test(`${scene}: a payment abroad stands when nothing could be put aside after it`, async ({
    page,
    context,
  }) => {
    test.slow();
    const ledger = await standIn(context);
    fill(ledger);
    await circleStandIn(context);
    await enter(page, scene);
    const check = (where: string) => checkPage(page, `${scene} ${where}`, [ABROAD]);
    await orderAbroad(page);
    // Only the one about putting something aside. No crate goes to another chain.
    await expect(page.locator('.tick input')).toHaveCount(1);
    await expect(page.locator('.tick input')).toBeChecked();
    await check('sending abroad with something put aside');
    await page.locator('.tick input').uncheck();
    await page.locator('form .main').click();
    const rows = page.locator('.summary > div');
    await rows.first().waitFor();
    const without = await rows.count();
    await page.locator('.slip > .buttons button').click();
    await page.locator('.tick input').check();
    await page.locator('form .main').click();
    await expect(rows).toHaveCount(without + 1);
    await check('that, read back');
    await agree(page);

    // It has left, and the page says so while it still tries to put something aside.
    await page.locator('.slip.end.fine').waitFor();
    await expect(rows).toHaveCount(without + 1);
    const news = page.locator('.slip.end .say').last();
    const trying = await news.innerText();
    await expect(page.locator('.slip.end .buttons')).toHaveCount(0);
    await check('putting something aside');
    await expect(page.locator('.slip.end .buttons')).toHaveCount(1, { timeout: 60_000 });
    await expect(news).not.toHaveText(trying);
    await expect(rows).toHaveCount(without);
    await check('nothing was put aside');
    // The two steps of the payment, and nothing else.
    expect(ledger.submitted).toHaveLength(2);
  });

test('a refused payment abroad never says something was put aside', async ({ page, context }) => {
  test.slow();
  const ledger = await standIn(context);
  fill(ledger);
  ledger.answer = 'refused';
  await circleStandIn(context);
  await enter(page);
  await orderAbroad(page);
  await page.locator('form .main').click();
  const rows = page.locator('.summary > div');
  await rows.first().waitFor();
  const before = await rows.count();
  await agree(page);
  await page.locator('.slip.end').waitFor();
  await expect(page.locator('.slip.end.fine')).toHaveCount(0);
  await expect(rows).toHaveCount(before - 1);
  await checkPage(page, 'refused abroad', [ABROAD]);
  // Only the first step went out, and it moves nothing.
  expect(new Set(ledger.submitted).size).toBe(1);
});
