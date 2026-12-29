import { fromDecimal, type Stroops } from '../lib/money.ts';
import { isSavings } from '../savings/contracts.ts';
import { readCrate, type Crate } from './crates.ts';
import { NETWORK, type Asset } from './network.ts';
import { MINTER } from '../abroad/contracts.ts';
import type { AccountState, Holding } from './payment.ts';

/** The network could not be reached, or gave an answer that can't be trusted. */
export class Unreachable extends Error {
  constructor(message = 'network unreachable') {
    super(message);
    this.name = 'Unreachable';
  }
}

export type Fetch = (url: string, init?: RequestInit) => Promise<Response>;

type Json = Record<string, unknown>;

const isJson = (value: unknown): value is Json => typeof value === 'object' && value !== null;

const text = (from: Json, key: string): string => {
  const value = from[key];
  if (typeof value !== 'string') throw new Unreachable(`bad answer: ${key}`);
  return value;
};

const records = (page: Json): Json[] => {
  const embedded = page['_embedded'];
  const list = isJson(embedded) ? embedded['records'] : undefined;
  if (!Array.isArray(list)) throw new Unreachable('bad answer: records');
  return list.filter(isJson);
};

const readAsset = (from: Json): Asset =>
  from['asset_type'] === 'native'
    ? { code: 'XLM', issuer: null }
    : { code: text(from, 'asset_code'), issuer: text(from, 'asset_issuer') };

/** Some records write a token as one piece of text. */
export function assetFromText(value: string): Asset {
  const [code, issuer] = value.split(':') as [string, string?];
  if (value === 'native') return { code: 'XLM', issuer: null };
  if (!issuer) throw new Unreachable('bad answer: asset');
  return { code, issuer };
}

export type EntryKind =
  | 'sent'
  | 'putAside'
  | 'tookBack'
  | 'received'
  | 'opened'
  | 'filled'
  | 'takenOut'
  | 'crateSent'
  | 'crateOpened'
  | 'crateTakenBack'
  | 'other';

export interface HistoryEntry {
  id: string;
  hash: string;
  kind: EntryKind;
  /** The other account or contract. Null when it is the pool or not known. */
  other: string | null;
  /** It left for another chain. Only this wallet's own notes say who it was for. */
  abroad?: true;
  asset: Asset | null;
  amount: Stroops | null;
  /** What was put aside in the same payment. */
  aside?: Stroops;
  time: string;
  memo: string;
}

/** Turns one Horizon record into one line of history, seen from `me`. */
export function readEntry(record: Json, me: string, pool: string): HistoryEntry | null {
  if (record['transaction_successful'] === false) return null;
  const tx = isJson(record['transaction']) ? record['transaction'] : {};
  const base = {
    id: text(record, 'id'),
    hash: text(record, 'transaction_hash'),
    time: text(record, 'created_at'),
    memo: tx['memo_type'] === 'text' && typeof tx['memo'] === 'string' ? tx['memo'] : '',
  };
  const between = (from: string, to: string, asset: Asset, amount: Stroops): HistoryEntry => {
    const mine = from === me;
    if (to === pool || from === pool)
      return { ...base, kind: mine ? 'filled' : 'takenOut', other: null, asset, amount };
    if (to === MINTER) return { ...base, kind: 'sent', other: null, abroad: true, asset, amount };
    return { ...base, kind: mine ? 'sent' : 'received', other: mine ? to : from, asset, amount };
  };
  switch (record['type']) {
    case 'payment':
    case 'path_payment_strict_send':
    case 'path_payment_strict_receive': {
      const [from, to] = [text(record, 'from'), text(record, 'to')];
      if (from !== me && to !== me) return null;
      return between(from, to, readAsset(record), fromDecimal(text(record, 'amount')));
    }
    case 'create_account': {
      const [from, to] = [text(record, 'funder'), text(record, 'account')];
      const amount = fromDecimal(text(record, 'starting_balance'));
      const asset: Asset = { code: 'XLM', issuer: null };
      return {
        ...base,
        kind: from === me ? 'sent' : 'opened',
        other: from === me ? to : from,
        asset,
        amount,
      };
    }
    case 'invoke_host_function': {
      const changes = record['asset_balance_changes'];
      const list = Array.isArray(changes) ? changes.filter(isJson) : [];
      const all = list.filter((change) => change['from'] === me || change['to'] === me);
      // Savings are told apart by where they go, never by size: they can be more than the payment.
      const saved = all.filter(({ from, to }) => isSavings(from) || isSavings(to));
      const mine = all.filter((change) => !saved.includes(change));
      const sum = saved.reduce((total, change) => total + fromDecimal(text(change, 'amount')), 0n);
      if (saved.length > 0 && mine.length === 0) {
        const kind = saved[0]!['from'] === me ? 'putAside' : 'tookBack';
        return { ...base, kind, other: null, asset: readAsset(saved[0]!), amount: sum };
      }
      // The pool's own fee is a second, smaller transfer. The line shows the amount that was moved.
      const main = mine
        .filter((change) => typeof change['from'] === 'string' && typeof change['to'] === 'string')
        .sort((a, b) =>
          fromDecimal(text(a, 'amount')) < fromDecimal(text(b, 'amount')) ? 1 : -1,
        )[0];
      if (!main) return null;
      const entry = between(
        text(main, 'from'),
        text(main, 'to'),
        readAsset(main),
        fromDecimal(text(main, 'amount')),
      );
      return sum > 0n ? { ...entry, aside: sum } : entry;
    }
    case 'create_claimable_balance': {
      // The receiver sees nothing here yet, or the history would spoil what is inside.
      if (record['source_account'] !== me) return null;
      const claimants = Array.isArray(record['claimants']) ? record['claimants'] : [];
      const to = claimants
        .filter(isJson)
        .map(({ destination }) => destination)
        .find((address) => address !== me);
      return {
        ...base,
        kind: 'crateSent',
        other: typeof to === 'string' ? to : null,
        asset: assetFromText(text(record, 'asset')),
        amount: fromDecimal(text(record, 'amount')),
      };
    }
    case 'claim_claimable_balance':
      // What was inside is kept somewhere else. See `inside`.
      return record['claimant'] === me
        ? { ...base, kind: 'crateOpened', other: null, asset: null, amount: null }
        : null;
    case 'account_merge':
      return { ...base, kind: 'other', other: null, asset: null, amount: null };
    default:
      return null;
  }
}

export type SubmitResult =
  | { state: 'done' }
  | { state: 'refused'; code: string }
  /** Nobody knows yet. Look the hash up, never assume. */
  | { state: 'unknown' };

/** What Stellar's public record says about a token and whoever issues it. */
export interface TokenFacts {
  /** The website the issuer names. Nobody has checked it. */
  site: string;
  holders: number;
  /** Nobody can hold it until the issuer says yes. */
  needsApproval: boolean;
  canFreeze: boolean;
  canTakeBack: boolean;
  /** The issuer gave up the right to change these rules. */
  rulesFixed: boolean;
}

export interface Horizon {
  /** Null when the issuer's account does not exist. */
  token(asset: { code: string; issuer: string }): Promise<TokenFacts | null>;
  account(address: string): Promise<AccountState | null>;
  history(address: string, pool: string, before?: string): Promise<HistoryEntry[]>;
  /** Crates this account may open now or later, newest first. */
  crates(address: string): Promise<Crate[]>;
  /** Null when it is gone. */
  crate(id: string, address: string): Promise<Crate | null>;
  /** The network's clock and current fee. */
  now(): Promise<{ time: number }>;
  fee(): Promise<Stroops>;
  submit(xdr: string): Promise<SubmitResult>;
  outcome(hash: string): Promise<'done' | 'failed' | 'missing'>;
  askFaucet(address: string): Promise<void>;
}

const TIMEOUT = 15_000;
export const HIGHEST_FEE: Stroops = 100_000n;

export function createHorizon(fetcher: Fetch = (url, init) => fetch(url, init)): Horizon {
  async function call(url: string, init: RequestInit = {}, timeout = TIMEOUT) {
    try {
      const response = await fetcher(url, {
        ...init,
        signal: AbortSignal.timeout(timeout),
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        cache: 'no-store',
      });
      const body: unknown = await response.json().catch(() => null);
      return { status: response.status, body: isJson(body) ? body : {} };
    } catch {
      throw new Unreachable();
    }
  }

  async function get(path: string): Promise<Json | null> {
    const { status, body } = await call(`${NETWORK.horizon}${path}`);
    if (status === 404) return null;
    if (status !== 200) throw new Unreachable(`status ${status}`);
    return body;
  }

  const must = async (path: string): Promise<Json> => {
    const body = await get(path);
    if (!body) throw new Unreachable('missing');
    return body;
  };

  /** Opened crates that were already looked up. They never change. */
  const known = new Map<string, HistoryEntry>();

  /** An opened crate's own record does not say what was inside or who sent it. */
  async function inside(entry: HistoryEntry, me: string): Promise<HistoryEntry> {
    const found = known.get(entry.id);
    if (found) return found;
    try {
      const effects = records(await must(`/operations/${entry.id}/effects?limit=20`));
      const claimed = effects.find((effect) => effect['type'] === 'claimable_balance_claimed')!;
      const sender = effects.find(
        (effect) => effect['type'] === 'claimable_balance_sponsorship_removed',
      )?.['former_sponsor'];
      const full: HistoryEntry = {
        ...entry,
        kind: sender === me ? 'crateTakenBack' : 'crateOpened',
        other: typeof sender === 'string' && sender !== me ? sender : null,
        asset: assetFromText(text(claimed, 'asset')),
        amount: fromDecimal(text(claimed, 'amount')),
      };
      known.set(entry.id, full);
      return full;
    } catch {
      // The line stays, without details, and they are asked for again next time.
      return { ...entry, kind: 'other' };
    }
  }

  return {
    async account(address) {
      const body = await get(`/accounts/${address}`);
      if (!body) return null;
      if (text(body, 'id') !== address || !Array.isArray(body['balances']))
        throw new Unreachable('bad answer: account');
      const holdings: Holding[] = [];
      for (const line of body['balances'].filter(isJson)) {
        if (line['asset_type'] === 'liquidity_pool_shares') continue;
        const balance = fromDecimal(text(line, 'balance'));
        const native = line['asset_type'] === 'native';
        holdings.push({
          asset: readAsset(line),
          balance,
          locked: fromDecimal(text(line, 'selling_liabilities')),
          room: native
            ? null
            : fromDecimal(text(line, 'limit')) -
              balance -
              fromDecimal(text(line, 'buying_liabilities')),
          authorized: native || line['is_authorized'] === true,
        });
      }
      const count = (key: string) => (typeof body[key] === 'number' ? body[key] : 0);
      const data = isJson(body['data']) ? body['data'] : {};
      return {
        address,
        sequence: text(body, 'sequence'),
        holdings,
        reserveEntries: count('subentry_count') + count('num_sponsoring') - count('num_sponsored'),
        // SEP-29: "MQ==" is "1".
        memoRequired: data['config.memo_required'] === 'MQ==',
      };
    },

    async token({ code, issuer }) {
      const query = `asset_code=${encodeURIComponent(code)}&asset_issuer=${issuer}`;
      const [account, page] = await Promise.all([
        get(`/accounts/${issuer}`),
        must(`/assets?${query}`),
      ]);
      if (!account) return null;
      if (text(account, 'id') !== issuer || !isJson(account['flags']))
        throw new Unreachable('bad answer: issuer');
      const flags = account['flags'];
      const found = records(page).find(
        (record) => record['asset_code'] === code && record['asset_issuer'] === issuer,
      );
      const accounts = found && isJson(found['accounts']) ? found['accounts'] : {};
      const site = account['home_domain'];
      return {
        // Whoever made the token wrote this, so only plain website names get through.
        site: typeof site === 'string' && /^[a-z0-9.-]{1,32}$/i.test(site) ? site : '',
        holders: Object.values(accounts).reduce<number>(
          (sum, count) => sum + (typeof count === 'number' ? count : 0),
          0,
        ),
        needsApproval: flags['auth_required'] === true,
        canFreeze: flags['auth_revocable'] === true,
        canTakeBack: flags['auth_clawback_enabled'] === true,
        rulesFixed: flags['auth_immutable'] === true,
      };
    },

    async history(address, pool, before) {
      const cursor = before ? `&cursor=${encodeURIComponent(before)}` : '';
      const page = await get(
        // Not "payments", because Stellar leaves crates out of that list.
        `/accounts/${address}/operations?order=desc&limit=50&join=transactions${cursor}`,
      );
      if (!page) return [];
      const entries = records(page).flatMap((record) => readEntry(record, address, pool) ?? []);
      return Promise.all(
        entries.map((entry) =>
          entry.kind === 'crateOpened' ? inside(entry, address) : Promise.resolve(entry),
        ),
      );
    },

    async crates(address) {
      const page = await get(`/claimable_balances?claimant=${address}&order=desc&limit=200`);
      return page ? records(page).flatMap((record) => readCrate(record, address) ?? []) : [];
    },

    async crate(id, address) {
      const record = await get(`/claimable_balances/${id}`);
      return record && readCrate(record, address);
    },

    async now() {
      const [ledger] = records(await must('/ledgers?order=desc&limit=1'));
      const time = Date.parse(ledger ? text(ledger, 'closed_at') : '');
      if (Number.isNaN(time)) throw new Unreachable('bad answer: closed_at');
      return { time };
    },

    async fee() {
      const stats = await must('/fee_stats');
      const charged = isJson(stats['fee_charged']) ? stats['fee_charged'] : {};
      const usual = typeof charged['p70'] === 'string' ? BigInt(charged['p70']) : 100n;
      // An offer, not a price: Stellar charges only what the ledger needs.
      return usual < 1000n ? 1000n : usual > HIGHEST_FEE ? HIGHEST_FEE : usual;
    },

    async submit(xdr) {
      const answer = await call(
        `${NETWORK.horizon}/transactions`,
        { method: 'POST', body: new URLSearchParams({ tx: xdr }) },
        35_000,
      ).catch(() => null);
      if (!answer) return { state: 'unknown' };
      if (answer.status === 200)
        return { state: answer.body['successful'] === true ? 'done' : 'unknown' };
      const extras = isJson(answer.body['extras']) ? answer.body['extras'] : {};
      const codes = isJson(extras['result_codes']) ? extras['result_codes'] : {};
      if (answer.status !== 400 || typeof codes['transaction'] !== 'string')
        return { state: 'unknown' };
      const inner = Array.isArray(codes['operations'])
        ? (codes['operations'] as unknown[]).find(
            (code) => typeof code === 'string' && code !== 'op_success',
          )
        : undefined;
      return { state: 'refused', code: typeof inner === 'string' ? inner : codes['transaction'] };
    },

    async outcome(hash) {
      const body = await get(`/transactions/${hash}`);
      if (!body) return 'missing';
      return body['successful'] === true ? 'done' : 'failed';
    },

    async askFaucet(address) {
      const { status } = await call(`${NETWORK.faucet}?addr=${address}`, {}, 30_000);
      // 400 also means "already funded", so the account itself decides.
      if (status !== 200 && !(await this.account(address))) throw new Unreachable('faucet');
    },
  };
}
