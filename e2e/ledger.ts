import type { BrowserContext, Page, Route } from '@playwright/test';
import { savingsStandIn, type PutAside } from './contracts.ts';

/** Published test vector 1 of SEP-5. Never holds anything. */
export const PHRASE = 'illness spike retreat truth genius clock brain pass fit cave bargain toe';
export const ME = 'GDRXE2BQUC3AZNPVFSCEZ76NJ3WWL25FYFK6RGZGIEKWE4SOOHSUJUJ6';
export const FRIENDS = [
  'GA5WUJ54Z23KILLCUOUNAKTPBVZWKMQVO4O6EQ5GHLAERIMLLHNCSKYH',
  'GCJOJQV2JK7RVRSD64WPIWETTAKIMJA3HC7MLZ3VURDQTWIWL27ZFMUJ',
  'GAQNFJEZWLX4MX6YFKQEPAXUH6SJRTTD4EAWGYOA34WNHNPW5EJXU4VV',
] as const;
/** A made-up address. Stands in for the project's own practice account. */
export const PRACTICE = 'GDRZJPWZ7OVPVSNYUW6XCJBE33FBWH72IK44MLVDSPVCHVUTG4TJLOJH';
export const USDC = 'GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5';
const EURC = 'GB3Q6QDZYTHWT7E5PVS3W7FUT5GVAFC5KSZFFLPU25GO7VTC3NM2ZTVO';
/** Two tokens from issuers the app does not know, both calling themselves USDC. */
export const TWINS = [FRIENDS[1], FRIENDS[2]] as const;
const POOL = 'CCVQ542UHTVJ7IMRH4A4X5IPPY5FTOHONQLFXBKRAOTSQBIIBW7RR3ZI';
const headers = { 'access-control-allow-origin': '*' };

const line = (code: string, issuer: string, balance: string) => ({
  asset_type: 'credit_alphanum4',
  asset_code: code,
  asset_issuer: issuer,
  balance,
  limit: '922337203685.4775807',
  buying_liabilities: '0.0000000',
  selling_liabilities: '0.0000000',
  is_authorized: true,
});
const native = (balance: string) => ({
  asset_type: 'native',
  balance,
  buying_liabilities: '0.0000000',
  selling_liabilities: '0.0000000',
});

export interface Ledger {
  /** Every transaction the page tried to send. */
  submitted: string[];
  answer: 'done' | 'refused' | 'silent';
  open: boolean;
  /** Sent transactions that added a token show up in the balances. */
  added: { code: string; issuer: string }[];
  /** Joins `added` when the next transaction is accepted. */
  adding: { code: string; issuer: string } | null;
  xlm: string;
  /** Crates on the ledger that this wallet may open, as Horizon writes them. */
  crates: { id: string }[];
  /** The issuer of the first unknown token has frozen it. */
  frozen: boolean;
  /** What the savings contracts hold for this wallet. */
  aside: PutAside;
}

/** A small stand-in for Stellar's servers, so these tests are fast and the same every time. */
export async function standIn(context: BrowserContext): Promise<Ledger> {
  const ledger: Ledger = {
    submitted: [],
    answer: 'done',
    open: true,
    added: [],
    adding: null,
    xlm: '9846.2107400',
    frozen: false,
    crates: [],
    aside: { goals: [], rule: null },
  };
  await savingsStandIn(context, ledger.aside);
  const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
  const payment = (
    id: number,
    from: string,
    to: string,
    amount: string,
    code: string | null,
    minutes: number,
    memo = '',
  ) => ({
    id: String(id),
    type: 'payment',
    transaction_hash: `${id}`.padStart(64, '0'),
    transaction_successful: true,
    created_at: ago(minutes),
    from,
    to,
    amount,
    ...(code
      ? {
          asset_type: 'credit_alphanum4',
          asset_code: code,
          asset_issuer: code === 'EURC' ? EURC : USDC,
        }
      : { asset_type: 'native' }),
    transaction: memo ? { memo_type: 'text', memo } : { memo_type: 'none' },
  });
  const history = [
    payment(9, FRIENDS[0], ME, '40.0000000', 'USDC', 24, 'USDC for the stellar rent'),
    payment(8, ME, FRIENDS[1], '12.5000000', null, 190),
    {
      id: '7',
      type: 'invoke_host_function',
      transaction_hash: '7'.padStart(64, '0'),
      transaction_successful: true,
      created_at: ago(1500),
      asset_balance_changes: [
        { asset_type: 'native', type: 'transfer', from: ME, to: POOL, amount: '20.1000000' },
      ],
      transaction: { memo_type: 'none' },
    },
    payment(6, FRIENDS[2], ME, '75.0000000', 'EURC', 2900),
    payment(5, ME, FRIENDS[0], '3.0000000', 'USDC', 4400),
    payment(4, FRIENDS[1], ME, '248.7500000', 'USDC', 9100),
    {
      id: '1',
      type: 'create_account',
      transaction_hash: '1'.padStart(64, '0'),
      transaction_successful: true,
      created_at: ago(20000),
      funder: FRIENDS[2],
      account: ME,
      starting_balance: '10000.0000000',
      transaction: { memo_type: 'none' },
    },
  ];
  // No test can click through the browser's own file window.
  await context.addInitScript(() =>
    Object.defineProperty(window, 'showSaveFilePicker', { value: undefined, configurable: true }),
  );
  await context.route('**/practice.json', (route) =>
    route.fulfill({ json: { address: PRACTICE } }),
  );
  const json = (route: Route, status: number, body: unknown) =>
    route.fulfill({ status, headers, json: body });
  await context.route('https://horizon-testnet.stellar.org/**', async (route) => {
    const url = new URL(route.request().url());
    const [, kind, id, more] = url.pathname.split('/');
    if (kind === 'accounts' && more === 'operations')
      return json(route, 200, { _embedded: { records: ledger.open ? history : [] } });
    if (kind === 'claimable_balances') {
      if (!id) return json(route, 200, { _embedded: { records: ledger.crates } });
      const crate = ledger.crates.find((one) => one.id === id);
      return json(route, crate ? 200 : 404, crate ?? {});
    }
    if (kind === 'accounts') {
      if (id === ME ? !ledger.open : !(FRIENDS as readonly string[]).includes(id!))
        return json(route, 404, {});
      return json(route, 200, {
        id,
        sequence: '103720918407102567',
        subentry_count: id === ME ? 4 + ledger.added.length : 1,
        flags: {
          auth_required: false,
          auth_revocable: true,
          auth_immutable: false,
          auth_clawback_enabled: true,
        },
        home_domain: 'aqua.example',
        num_sponsoring: 0,
        num_sponsored: 0,
        data: {},
        balances:
          id === ME
            ? [
                line('USDC', USDC, '1204.5000000'),
                line('EURC', EURC, '75.0000000'),
                { ...line('USDC', TWINS[0], '7.0000000'), is_authorized: !ledger.frozen },
                line('USDC', TWINS[1], '0.0000000'),
                ...ledger.added.map(({ code, issuer }) => line(code, issuer, '0.0000000')),
                native(ledger.xlm),
              ]
            : [line('USDC', USDC, '10.0000000'), native('100.0000000')],
      });
    }
    if (kind === 'assets')
      return json(route, 200, {
        _embedded: {
          records: [
            {
              asset_code: url.searchParams.get('asset_code'),
              asset_issuer: url.searchParams.get('asset_issuer'),
              accounts: { authorized: 41200 },
            },
          ],
        },
      });
    if (kind === 'ledgers')
      return json(route, 200, {
        _embedded: { records: [{ closed_at: new Date().toISOString() }] },
      });
    if (kind === 'fee_stats') return json(route, 200, { fee_charged: { p70: '100' } });
    if (kind === 'transactions' && route.request().method() === 'POST') {
      ledger.submitted.push(new URLSearchParams(route.request().postData() ?? '').get('tx') ?? '');
      if (ledger.answer === 'silent') return route.abort();
      if (ledger.answer === 'done' && ledger.adding) ledger.added.push(ledger.adding);
      ledger.adding = null;
      return ledger.answer === 'done'
        ? json(route, 200, { successful: true })
        : json(route, 400, {
            extras: { result_codes: { transaction: 'tx_failed', operations: ['op_underfunded'] } },
          });
    }
    return json(route, 404, {});
  });
  return ledger;
}

/** A crate as Horizon writes it. */
export const crate = (
  n: number,
  from: string,
  to: string,
  asset: string,
  amount: string,
  backFrom = Date.now() + 5 * 86_400_000,
) => ({
  id: `00000000${String(n).padStart(64, '0')}`,
  asset,
  amount,
  sponsor: from,
  last_modified_time: new Date(Date.now() - 3_600_000).toISOString(),
  claimants: [
    { destination: to, predicate: { unconditional: true } },
    {
      destination: from,
      predicate: { not: { abs_before_epoch: String(Math.floor(backFrom / 1000)) } },
    },
  ],
});

export const PIN = 'maple 7 river';

export const LIBRARY = ['Corner Bakery', 'Fabric Shop', 'Seed Shop'] as const;

/** Saves a theme from the marketplace, puts it on, and goes back to the first page. */
export async function wearFromMarketplace(page: Page, title: string): Promise<void> {
  const places = page.getByRole('navigation').getByRole('button');
  await places.nth(3).click();
  await page.getByRole('button', { name: 'Marketplace' }).click();
  await page.getByRole('button', { name: `Save to My themes ${title}` }).click();
  await page.getByRole('button', { name: `Use it ${title}` }).click();
  await page.locator('html[data-scene=skin]').waitFor();
  await places.first().click();
  await page.locator('.stock').waitFor();
}

/** Restores the test wallet and lands on the first page, in any look. */
export async function enter(page: Page, scene = 'timber'): Promise<void> {
  await page.goto('/');
  if (scene === 'sea') await page.getByRole('radio', { name: 'Deep Sea' }).check();
  await page.getByRole('button', { name: 'I have a recovery phrase' }).click();
  await page.getByLabel('Recovery phrase').fill(PHRASE);
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByLabel('PIN or passphrase').fill(PIN);
  await page.getByLabel('Type it again').fill(PIN);
  await page.getByRole('button', { name: 'Finish' }).click();
  await page.locator('.stock, .start').first().waitFor();
  if (scene !== 'timber' && scene !== 'sea') await wearFromMarketplace(page, scene);
}
