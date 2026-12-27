import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { findLeaks } from '@kahmo/disguise';
import { enter, FRIENDS, ME, PIN, standIn } from './ledger.ts';

const nav = (page: Page, index: number) =>
  page.getByRole('navigation').getByRole('button').nth(index).click();

const checkPet = async (page: Page) => {
  const { violations } = await new AxeBuilder({ page })
    .include('.pet')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'])
    .analyze();
  expect.soft(violations.map(({ id }) => id)).toEqual([]);
  expect.soft(findLeaks(await page.locator('.pet').innerText(), [ME, ...FRIENDS])).toEqual([]);
};

for (const [scene, asleep, fees, held, receive] of [
  ['timber', 'The dog is asleep.', 'hardly any nails left', 'growling at the', 'Take a delivery'],
  ['sea', 'The turtle is asleep.', 'hardly any shells left', 'will not leave the', 'Bring in'],
] as const)
  test(`${scene}: the pet sleeps, then gets up for a real problem`, async ({ page, context }) => {
    const ledger = await standIn(context);
    await enter(page, scene);
    const pet = page.locator('.pet');
    await expect(pet).toContainText(asleep);
    await expect(pet.getByRole('button')).toHaveCount(0);
    await checkPet(page);

    ledger.frozen = true;
    await page.locator('.quiet button').click();
    await expect(pet).toContainText(held);
    await expect(pet).not.toContainText('{goods}');
    await checkPet(page);
    await pet.getByRole('button').click();
    await expect(page.locator('.pet')).toHaveCount(0);
    await nav(page, 0);

    // Four entries keep 3 XLM back, so less than 1 is left to spend.
    ledger.xlm = '3.9000000';
    await page.locator('.quiet button').click();
    await expect(pet).toContainText(fees);
    await checkPet(page);
    await pet.getByRole('button').click();
    await expect(page.locator('h1')).toHaveText(receive);
  });

test('the pet makes the spare copy, and goes back to sleep', async ({ page, context }) => {
  await standIn(context);
  await enter(page);
  const pet = page.locator('.pet');
  await page.locator('.keep').first().click();
  await expect(pet).toContainText('The dog has your notebook.');
  await checkPet(page);
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    pet.getByRole('button', { name: 'Make a spare copy' }).click(),
  ]);
  expect(download.suggestedFilename()).toMatch(/^notebook-/);
  await expect(pet).toContainText('The spare copy is in your downloads.');
  await expect(pet).toBeFocused();
  // Asking after every single name would be nagging, so a second one can wait.
  await page.reload();
  await page.locator('input[type=password]').fill(PIN);
  await page.getByRole('button', { name: 'Open the gate' }).click();
  await expect(pet).toContainText('The dog is asleep.');
  await page.locator('.keep').first().click();
  await expect(page.locator('.keep')).toHaveCount(1);
  await expect(pet).toContainText('The dog is asleep.');
});

test('a payment without an answer is told once, with or without the pet', async ({
  page,
  context,
}) => {
  const ledger = await standIn(context);
  ledger.answer = 'silent';
  await enter(page);
  await nav(page, 2);
  await page.locator('input.hidden-text').fill(FRIENDS[0]);
  await page.locator('form.add .main').click();
  await nav(page, 0);
  await page.locator('.signs button').first().click();
  await page.locator('select').selectOption({ index: 1 });
  await page.locator('.quantity').fill('20');
  await page.locator('form .main').click();
  await page.locator('.first button').click();
  await page.locator('dialog input').fill(PIN);
  await page.locator('dialog .main').click();
  await page.locator('.first .main').click();
  await page.locator('.code input').fill(PIN);
  await page.locator('.code .main').click();
  await expect(page.locator('.journey.going')).toBeVisible();
  await expect.poll(() => ledger.submitted.length).toBeGreaterThan(0);

  const told = page.getByText(/no word from the road/);
  await nav(page, 0);
  await expect(page.locator('.pet')).toContainText('The dog is watching the gate.');
  await expect(told).toHaveCount(1);
  await expect(page.locator('.pet').getByRole('button')).toHaveCount(0);
  await expect(page.locator('.signs button').first()).toBeDisabled();
  await checkPet(page);

  await nav(page, 3);
  await page.getByRole('checkbox', { name: 'Keep a yard dog' }).uncheck();
  await nav(page, 0);
  await expect(page.locator('.pet')).toHaveCount(0);
  await expect(told).toHaveCount(1);
});

test('the pet can be sent away and called back', async ({ page, context }) => {
  await standIn(context);
  await enter(page);
  await nav(page, 3);
  await page.getByRole('checkbox', { name: 'Keep a yard dog' }).uncheck();
  await nav(page, 0);
  await expect(page.locator('.stock')).toBeVisible();
  await expect(page.locator('.pet')).toHaveCount(0);
  await nav(page, 3);
  await page.getByRole('checkbox', { name: 'Keep a yard dog' }).check();
  await nav(page, 0);
  await expect(page.locator('.pet')).toBeVisible();
});
