import { createContext, useContext, useMemo, useSyncExternalStore } from 'react';
import {
  renameFuel,
  themes,
  type Art,
  type Goods,
  type Skin,
  type ProblemKey,
  type Theme,
} from '@kahmo/disguise';
import { report } from '../lib/debug.ts';
import type { AmountProblem } from '../lib/money.ts';
import { WrongPin } from '../keys/vault.ts';
import { PasskeyRefused } from '../keys/passkey.ts';
import { PocketProblem, type Pocket, type PocketView } from '../pocket/pocket.ts';
import { SavingsProblem, type Savings, type SavingsView } from '../savings/savings.ts';
import { CannotPay, TooSoon, type View, type Wallet } from '../state/wallet.ts';
import { wornBy, type Book } from '../state/book.ts';
import { Unreachable } from '../stellar/horizon.ts';
import { assetId, knownFor, realName, XLM, type Asset } from '../stellar/network.ts';
import type { Settled } from '../stellar/outbox.ts';
import { real } from '../words/real.ts';

export type Place =
  | 'home'
  | 'people'
  | 'pocket'
  | 'settings'
  | 'themes'
  | 'send'
  | 'receive'
  | 'goods'
  | 'crate'
  | 'savings';

/** What a page should be about. A crate is named by its id, so nothing real is kept here. */
export interface About {
  crate?: string;
  asset?: Asset;
}

export interface AppTools {
  wallet: Wallet;
  pocket: Pocket;
  savings: Savings;
  /** Asks who is looking, then shows real details. */
  askToPeek: () => void;
  go: (place: Place, about?: About) => void;
  about: About;
}

export const AppContext = createContext<AppTools | null>(null);

export function useApp(): AppTools {
  const app = useContext(AppContext);
  if (!app) throw new Error('no app');
  return app;
}

export const useView = (): View => {
  const { wallet } = useApp();
  return useSyncExternalStore(wallet.subscribe, () => wallet.view);
};

export const usePocket = (): PocketView => {
  const { pocket } = useApp();
  return useSyncExternalStore(pocket.subscribe, () => pocket.view);
};

export const useSavings = (): SavingsView => {
  const { savings } = useApp();
  return useSyncExternalStore(savings.subscribe, () => savings.view);
};

/** A look, together with the names this person's tokens go by in it. */
export interface Look extends Theme {
  token(asset: Asset): Goods;
}

/** The saved theme that is on. Null for the two looks that come with the app. */
export const useSkin = (): Skin | null => {
  const { theme, skins } = useView();
  return skins.find(({ skin }) => skin.id === theme)?.skin ?? null;
};

/** The words of a look, before the user's own names for things. */
export const wordsOf = ({ theme, skins }: Pick<View, 'theme' | 'skins'>): Theme =>
  skins.find(({ skin }) => skin.id === theme)?.theme ?? themes[theme === 'sea' ? 'sea' : 'timber'];

/** The disguise as this person has set it up, whether or not someone is looking underneath. */
export function disguiseOf(book: Book | null, plain: Theme): Look {
  const fuel = book && wornBy(book, assetId(XLM), plain);
  const theme = fuel && fuel !== plain.goods.xlm ? renameFuel(plain, fuel) : plain;
  return {
    ...theme,
    token: (asset) => (book && wornBy(book, assetId(asset), plain)) ?? theme.goods.unknown,
  };
}

const REAL: Look = {
  ...real,
  token: (asset) => ({ one: realName(asset), many: realName(asset) }),
};

/** The drawing for a token. One with a name of its own is kept in a plain closed box or jar. */
export function artOf(book: Book, asset: Asset): Art {
  const dress = book.tokens?.find((token) => token.id === assetId(asset));
  if (dress?.name) return 'unknown';
  return dress?.slot ?? knownFor(asset)?.goods ?? 'unknown';
}

/** The words to use right now: the disguise, or the plain ones while someone looks underneath. */
export function useTheme(): Look {
  const { theme, skins, book, realUntil } = useView();
  const disguise = useMemo(() => disguiseOf(book, wordsOf({ theme, skins })), [book, theme, skins]);
  return realUntil ? REAL : disguise;
}

/** Finds the sentence for anything that went wrong. Never shows a raw error. */
export function explain(error: unknown, theme: Theme): string {
  report('explain', error);
  if (error instanceof TooSoon) {
    const seconds = Math.max(1, Math.ceil((error.until - Date.now()) / 1000));
    const wait = seconds > 90 ? `${Math.ceil(seconds / 60)} minutes` : `${seconds} seconds`;
    return `Too many tries. Wait ${wait}, then try again.`;
  }
  if (error instanceof PasskeyRefused)
    return `Your fingerprint or face was not read. Use the ${theme.words.code.toLowerCase()} instead.`;
  return theme.problems[problemOf(error)];
}

function problemOf(error: unknown): ProblemKey {
  if (error instanceof WrongPin) return 'wrongCode';
  if (
    error instanceof CannotPay ||
    error instanceof PocketProblem ||
    error instanceof SavingsProblem
  )
    return error.problem;
  if (error instanceof Unreachable) return 'offline';
  return 'unknown';
}

/** What to say about an amount that can't be read. */
export const AMOUNT_PROBLEMS: Record<AmountProblem, ProblemKey> = {
  empty: 'amountZero',
  format: 'amountFormat',
  decimals: 'amountDecimals',
  zero: 'amountZero',
  large: 'amountLarge',
};

export const settledProblem = (settled: Settled): ProblemKey | null =>
  settled.state === 'done' ? null : settled.state === 'failed' ? 'refused' : settled.state;
