import { expect, test, type Browser, type Page } from '@playwright/test';
import { StrKey } from '@stellar/stellar-sdk/base';
import { PIN } from '../ledger.ts';

/**
 * The private pocket for real, on testnet, with two wallets made on the spot.
 * Run with: npm run test:e2e:testnet
 */
test.setTimeout(9 * 60_000);

const started = Date.now();
const say = (text: string) =>
  process.stdout.write(`${((Date.now() - started) / 1000).toFixed(0)}s ${text}\n`);
const nav = (page: Page, index: number) =>
  page.getByRole('navigation').getByRole('button').nth(index).click();
const code = (page: Page, within: string) =>
  page.locator(`${within} input[type=password]`).fill(PIN);

async function peek(page: Page) {
  await page.getByRole('button', { name: 'Look underneath' }).first().click();
  await code(page, 'dialog');
  await page.getByRole('button', { name: 'Look', exact: true }).click();
  await expect(page.getByText('Real details are showing.')).toBeVisible();
}

async function makeWallet(browser: Browser, name: string) {
  const context = await browser.newContext();
  const page = await context.newPage();
  page.on('pageerror', (error) => say(`${name} page error: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error' && !message.text().includes('404'))
      say(`${name} console: ${message.text().slice(0, 300)}`);
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'Make a new wallet' }).click();
  const words = await page.locator('.phrase li').allInnerTexts();
  await page.getByRole('button', { name: 'I have written them down' }).click();
  for (const label of await page.locator('form label').allInnerTexts())
    await page
      .getByLabel(label, { exact: true })
      .fill(words[Number(label.replace('Word ', '')) - 1]!);
  await page.getByRole('button', { name: 'Check', exact: true }).click();
  await page.getByLabel('PIN or passphrase').fill(PIN);
  await page.getByLabel('Type it again').fill(PIN);
  await page.getByRole('button', { name: 'Finish' }).click();
  await page.locator('.start .main').click();
  await page.locator('.stock').waitFor({ timeout: 40_000 });
  say(`${name} is open`);
  return { page, context, words };
}

async function setUp(page: Page, name: string) {
  await nav(page, 1);
  await page.locator('.slip .main').click({ timeout: 60_000 });
  await page.locator('.held').waitFor({ timeout: 150_000 });
  say(`${name} pocket is set up`);
}

/** Everything Stellar shows the world about an account's transactions, as hex. */
async function publicRecord(address: string): Promise<{ hex: string; count: number }> {
  const answer = await fetch(
    `https://horizon-testnet.stellar.org/accounts/${address}/transactions?limit=50&order=desc`,
  );
  const page = (await answer.json()) as {
    _embedded: { records: { envelope_xdr: string; result_xdr: string; fee_meta_xdr: string }[] };
  };
  const { records } = page._embedded;
  const parts = records.flatMap((tx) => [tx.envelope_xdr, tx.result_xdr, tx.fee_meta_xdr]);
  return {
    hex: parts.map((part) => Buffer.from(part, 'base64').toString('hex')).join(' '),
    count: records.length,
  };
}
const keyOf = (address: string) =>
  Buffer.from(StrKey.decodeEd25519PublicKey(address)).toString('hex');

/** The real main address, and the pocket's once it is set up. */
async function addresses(page: Page): Promise<string[]> {
  await nav(page, 0);
  await page.locator('.signs button').nth(1).click();
  await peek(page);
  const shown = await page.locator('.receive .address').allInnerTexts();
  await page.getByRole('button', { name: 'Cover it up' }).click();
  return shown.map((text) => text.replace(/\s/g, ''));
}

/** Moves money and waits for the end page. */
async function move(page: Page, way: number, amount: string, name: string) {
  await page.locator('.ways button').nth(way).click();
  if (way === 0) await page.locator('select').selectOption({ index: 1 });
  await page.locator('.quantity').fill(amount);
  await page.locator('form .main').click();
  if (way === 0) {
    await page.locator('.first').waitFor({ timeout: 60_000 });
    await peek(page);
    await page.locator('.first .main').click();
  }
  const from = Date.now();
  await code(page, '.code');
  await page.locator('.code .main').click();
  await expect(page.locator('.journey.arrived')).toBeVisible({ timeout: 150_000 });
  say(`${name} took ${((Date.now() - from) / 1000).toFixed(1)}s`);
  await page.getByRole('button', { name: 'Done' }).click();
}

test('fill, pay privately, receive, take out', async ({ browser }) => {
  const [ada, obi] = await Promise.all([makeWallet(browser, 'A'), makeWallet(browser, 'B')]);
  await Promise.all([setUp(ada.page, 'A'), setUp(obi.page, 'B')]);

  const [adaMain, adaPocket] = await addresses(ada.page);
  const [obiMain, obiPocket] = await addresses(obi.page);
  for (const address of [adaMain, adaPocket, obiMain, obiPocket])
    expect(address).toMatch(/^G[A-Z2-7]{55}$/);

  // B stands in for the project's practice account, which is only ever paid. The answer is
  // swapped inside the page, because routing hangs once the pocket's workers are running.
  await ada.page.evaluate((address) => {
    const real = window.fetch.bind(window);
    window.fetch = (input, init) =>
      input === '/practice.json' ? Promise.resolve(Response.json({ address })) : real(input, init);
  }, obiPocket);
  await nav(ada.page, 2);
  await ada.page.getByRole('button', { name: 'Add a practice customer' }).click();
  await expect(ada.page.locator('.people li')).toContainText('Practice Pal');
  await nav(ada.page, 1);
  await move(ada.page, 1, '20', 'fill');
  await expect(ada.page.locator('.held')).toHaveText('20 nails', { timeout: 60_000 });
  await move(ada.page, 0, '5', 'private payment');
  // The pool keeps 0.1 of every private payment.
  await expect(ada.page.locator('.held')).toHaveText('14.9 nails', { timeout: 60_000 });

  await nav(obi.page, 1);
  await expect(async () => {
    await obi.page.locator('section .buttons button').last().click();
    await expect(obi.page.locator('.held')).toHaveText('5 nails', { timeout: 8000 });
  }).toPass({ timeout: 90_000 });
  say('B received it');
  await move(obi.page, 2, '3', 'take out');
  await expect(obi.page.locator('.held')).toHaveText('1.9 nails', { timeout: 60_000 });
  await nav(obi.page, 0);
  await expect(obi.page.locator('.history')).toContainText('Unloaded', { timeout: 60_000 });

  // What anyone can read on the ledger must not tie the four accounts together.
  const accounts = { adaMain, adaPocket, obiMain, obiPocket } as Record<string, string>;
  for (const [name, address] of Object.entries(accounts)) {
    const { hex, count } = await publicRecord(address);
    expect(count, name).toBeGreaterThan(0);
    expect(hex, `${name} must be in its own record`).toContain(keyOf(address));
    for (const [other, hidden] of Object.entries(accounts))
      if (other !== name) expect(hex.includes(keyOf(hidden)), `${name} shows ${other}`).toBe(false);
  }
  say('the public record ties none of the four accounts together');

  // The same words on a new device bring the pocket's money back.
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto('/');
  await page.getByRole('button', { name: 'I have a recovery phrase' }).click();
  await page.getByLabel('Recovery phrase').fill(ada.words.join(' '));
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByLabel('PIN or passphrase').fill(PIN);
  await page.getByLabel('Type it again').fill(PIN);
  await page.getByRole('button', { name: 'Finish' }).click();
  await page.locator('.stock').waitFor({ timeout: 40_000 });
  await nav(page, 1);
  await expect(page.locator('.held')).toHaveText('14.9 nails', { timeout: 150_000 });
  say('A came back from the words alone');
});
