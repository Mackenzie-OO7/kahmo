import type { Keypair } from '@stellar/stellar-sdk/base';
import { toDecimal, type Stroops } from '../lib/money.ts';
import { findPerson, type Book, type Trip } from '../state/book.ts';
import { CannotPay, type How, type Wallet } from '../state/wallet.ts';
import { Unreachable } from '../stellar/horizon.ts';
import { assetId, XLM } from '../stellar/network.ts';
import { outgoing, type Outgoing, type Settled } from '../stellar/outbox.ts';
import { holdingOf, spendable } from '../stellar/payment.ts';
import { readAbroad } from './chains.ts';
import { createCircle, type Circle } from './circle.ts';
import { GOES_ABROAD } from './contracts.ts';
import { checkTrip, expected, MOST_FEE, type AllowedTrip } from './guard.ts';
import type { Builder } from './rpc.ts';

export interface Helpers {
  circle: Circle;
  open(): Promise<Builder>;
}

const HELPERS: Helpers = {
  circle: createCircle(),
  open: async () => (await import('./rpc.ts')).openBuilder(),
};

/** Two transactions, so two fees. */
export const TRIP_FEE = 2n * MOST_FEE;
/** About eight minutes. What Circle's contract may take ends by itself if the second step never comes. */
const ALLOWED_LEDGERS = 100;
const MOST_TRIPS = 100;
/** Shipping is shown in steps of 0.001. */
const STEP = 10_000n;
/** Deliveries take seconds. After this long without one, the user is told that something is wrong. */
const TOO_LONG = 15 * 60_000;

/**
 * Circle's price moves by up to three percent within a minute. Five percent more, rounded up, so
 * that it still covers the price once somebody has read it and typed their code.
 */
export const withRoom = (price: Stroops): Stroops =>
  ((price * 105n + 100n * STEP - 1n) / (100n * STEP)) * STEP;

/**
 * Checks whether `amount` can reach someone on another chain, and says what to pay for shipping.
 * Once that was `agreed` to, it stays the same for as long as it covers the price.
 */
export async function planAbroad(
  wallet: Wallet,
  id: string,
  amount: Stroops,
  { circle }: Pick<Helpers, 'circle'> = HELPERS,
  agreed?: Stroops,
): Promise<Stroops> {
  const to = readAbroad(id);
  if (!to) throw new Error('not abroad');
  if (amount % 10n) throw new CannotPay('abroadDecimals');
  const account = await wallet.tools.horizon.account(wallet.view.book!.mainAddress);
  const holding = account && holdingOf(account, GOES_ABROAD);
  if (!holding) throw new CannotPay('noHolding');
  if (!holding.authorized) throw new CannotPay('frozen');
  if (spendable(account, XLM, 0n) < TRIP_FEE) throw new CannotPay('noFeeMoney');
  const price = await circle.shipping(to.chain.domain, amount);
  // The user agreed to less than it costs now. They have to see that first.
  if (agreed !== undefined && price > agreed) throw new CannotPay('abroadPrice');
  const shipping = agreed ?? withRoom(price);
  if (amount + shipping > spendable(account, GOES_ABROAD, 0n)) throw new CannotPay('notEnough');
  return shipping;
}

/**
 * Sends USDC to another chain. The first transaction lets Circle's contract take exactly this
 * much, and the second one hands it over. `agreed` is what the user confirmed on screen.
 * `after` runs once it has left for certain, while the key is still open.
 */
export async function sendAbroad(
  wallet: Wallet,
  how: How,
  agreed: { to: string; amount: Stroops; shipping: Stroops },
  helpers = HELPERS,
  after?: (key: Keypair) => Promise<unknown>,
): Promise<Settled> {
  const { to: id, amount, shipping } = agreed;
  const to = readAbroad(id);
  if (wallet.view.book?.outbox) throw new CannotPay('busy');
  if (!to || !findPerson(wallet.view.book!, id)?.checked) throw new Error('not checked');
  await planAbroad(wallet, id, amount, helpers, shipping);

  const { horizon } = wallet.tools;
  const me = wallet.view.book!.mainAddress;
  const all = amount + shipping;
  const about = {
    toAddress: id,
    asset: assetId(GOES_ABROAD),
    amount: toDecimal(all),
    kind: 'abroad' as const,
  };
  const builder = await helpers.open();
  // One code for everything. The key is only open while it is on its way.
  return wallet.signWithMain(how, async (key) => {
    const sign = async (allowed: AllowedTrip): Promise<Outgoing> => {
      const [from, { time }] = await Promise.all([horizon.account(me), horizon.now()]);
      if (!from) throw new CannotPay('noHolding');
      const tx = checkTrip(await builder.build(from, time, expected(allowed)), allowed);
      tx.sign(key);
      return outgoing(tx, about);
    };
    const until = (await builder.ledger()) + ALLOWED_LEDGERS;
    const allowed = await wallet.sendSigned(await sign({ act: 'allow', me, amount: all, until }));
    if (allowed.state !== 'done') return allowed;
    const outbox = await sign({ act: 'ship', me, amount: all, to, shipping });
    const trip: Trip = { hash: outbox.hash, to: id, at: Date.now(), there: false };
    // Both at once, so nothing can look for the trip before it is known to be on its way.
    await wallet.update((book) => ({
      ...book,
      outbox,
      trips: [trip, ...(book.trips ?? [])].slice(0, MOST_TRIPS),
    }));
    const settled = await wallet.sendSigned(outbox);
    if (settled.state === 'done') await after?.(key);
    return settled;
  });
}

export const tripOf = (book: Book, hash: string): Trip | undefined =>
  book.trips?.find((trip) => trip.hash === hash);

export const isStuck = ({ there, failed, at }: Trip, now = Date.now()): boolean =>
  !there && (failed === true || now - at > TOO_LONG);

/** Asks how far everything on its way has got. Says nothing when there is no answer. */
export async function checkTrips(
  wallet: Wallet,
  { circle }: Pick<Helpers, 'circle'> = HELPERS,
): Promise<void> {
  const book = wallet.view.book;
  const going = (book?.trips ?? []).filter(
    ({ hash, there }) => !there && hash !== book?.outbox?.hash,
  );
  await Promise.all(
    going.map(async ({ hash, failed = false }) => {
      try {
        const state = await circle.delivery(hash);
        // Nothing new. Circle may try a failed one again, so that is not the end of it.
        if (state === (failed ? 'failed' : 'going')) return;
        // Circle has not seen it. It may have been turned back by Stellar, or never got there.
        if (state === null && (await wallet.tools.horizon.outcome(hash)) === 'done') return;
        await wallet.update((now) => ({
          ...now,
          trips: (now.trips ?? []).flatMap((trip) =>
            trip.hash !== hash
              ? trip
              : state === null
                ? []
                : { ...trip, there: state === 'there', failed: state === 'failed' },
          ),
        }));
      } catch (error) {
        // Locked meanwhile, or nobody answered. It is asked again later.
        if (wallet.view.book && !(error instanceof Unreachable)) throw error;
      }
    }),
  );
}
