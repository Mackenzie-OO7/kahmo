import { TransactionBuilder } from '@stellar/stellar-sdk/base';
import { expect, test, type Page } from '@playwright/test';
import { enter, FRIENDS, ME, PIN, standIn, USDC } from './ledger.ts';

const nav = (page: Page, index: number) =>
  page.getByRole('navigation').getByRole('button').nth(index).click();

async function writeDocket(page: Page) {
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
}

test('sends exactly what was shown, once', async ({ page, context }) => {
  const ledger = await standIn(context);
  await enter(page);
  await writeDocket(page);
  await page.locator('.code .main').dblclick();
  await page.locator('.journey.arrived').waitFor();
  expect(ledger.submitted).toHaveLength(1);
  const tx = TransactionBuilder.fromXDR(ledger.submitted[0]!, 'Test SDF Network ; September 2015');
  expect(tx).toMatchObject({
    source: ME,
    operations: [
      {
        type: 'payment',
        destination: FRIENDS[0],
        amount: '20.0000000',
        asset: { code: 'USDC', issuer: USDC },
      },
    ],
  });
  expect(tx.operations).toHaveLength(1);
});

test('a refused payment says so', async ({ page, context }) => {
  const ledger = await standIn(context);
  ledger.answer = 'refused';
  await enter(page);
  await writeDocket(page);
  await page.locator('.code .main').click();
  await expect(page.locator('.journey.stopped')).toBeVisible();
  await expect(page.locator('.journey.arrived')).toHaveCount(0);
});

test('a wrong code sends nothing, and enough wrong codes mean a wait', async ({
  page,
  context,
}) => {
  const ledger = await standIn(context);
  await enter(page);
  await writeDocket(page);
  for (let i = 0; i < 6; i++) {
    await page.locator('.code input').fill('not the code');
    await page.locator('.code .main').click();
    await expect(page.locator('.code .error')).toBeVisible();
    await expect(page.locator('.code .main')).toHaveAttribute('aria-disabled', 'false');
  }
  await expect(page.locator('.code .error')).toContainText('Too many tries');
  expect(ledger.submitted).toEqual([]);
});

test('the wallet is still there after a reload, behind its lock', async ({ page, context }) => {
  await standIn(context);
  await enter(page, 'sea');
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Deep Sea' })).toBeVisible();
  await expect(page.locator('.stock')).toHaveCount(0);
  await page.locator('.code input').fill(PIN);
  await page.locator('.code .main').click();
  await expect(page.locator('.stock')).toBeVisible();
  const kept = await page.evaluate(async () => {
    const all: string[] = [JSON.stringify({ ...localStorage })];
    for (const { name } of await indexedDB.databases()) {
      const db = await new Promise<IDBDatabase>((resolve) => {
        const ask = indexedDB.open(name!);
        ask.onsuccess = () => resolve(ask.result);
      });
      for (const store of db.objectStoreNames)
        all.push(
          JSON.stringify(
            await new Promise((resolve) => {
              const ask = db.transaction(store).objectStore(store).getAll();
              ask.onsuccess = () => resolve(ask.result);
            }),
          ),
        );
      db.close();
    }
    return all.join('\n');
  });
  for (const secret of ['illness', 'spike', ME, FRIENDS[0], PIN])
    expect(kept).not.toContain(secret);
});

test('a second tab cannot open the wallet until it takes over', async ({ page, context }) => {
  await standIn(context);
  await enter(page);
  const second = await context.newPage();
  await second.goto('/');
  await expect(second.locator('.gate p')).toBeVisible();
  await second.locator('.gate .main').click();
  await expect(second.locator('.code input')).toBeVisible();
  await expect(page.locator('.gate p')).toBeVisible();
  await expect(page.locator('.stock')).toHaveCount(0);
});

test('unlocks with a fingerprint or face', async ({ page, context }) => {
  await standIn(context);
  const cdp = await context.newCDPSession(page);
  await cdp.send('WebAuthn.enable');
  await cdp.send('WebAuthn.addVirtualAuthenticator', {
    options: {
      protocol: 'ctap2',
      ctap2Version: 'ctap2_1',
      transport: 'internal',
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      hasPrf: true,
      automaticPresenceSimulation: true,
    },
  });
  await enter(page);
  await nav(page, 3);
  await page.locator('main').getByRole('button', { name: 'Look underneath' }).click();
  await page.locator('dialog input').fill(PIN);
  await page.locator('dialog .main').click();
  await page.getByRole('button', { name: 'Unlock with fingerprint or face' }).click();
  await page.locator('.code input').fill(PIN);
  await page.locator('.code .main').click();
  await expect(page.getByText('You can now unlock with your fingerprint or face.')).toBeVisible();
  await page.reload();
  await page.getByRole('button', { name: 'Use fingerprint or face' }).click();
  await expect(page.locator('.stock')).toBeVisible();
});

test('a secret key pasted as an address is cleared', async ({ page, context }) => {
  await standIn(context);
  await enter(page);
  await nav(page, 2);
  // Published SEP-5 test key, not anyone's.
  await page
    .locator('input.hidden-text')
    .fill('SBGWSG6BTNCKCOB3DIFBGCVMUPQFYPA2G4O34RMTB343OYPXU5DJDVMN');
  await page.locator('form.add .main').click();
  await expect(page.locator('input.hidden-text')).toHaveValue('');
  await expect(page.locator('form.add .error')).toBeVisible();
});
