import type { GoodsKey } from '@kahmo/disguise';
import { parseAddress, type AddressProblem } from './address.ts';

/** Testnet only. The private payment library has not been audited for real money. */
export const NETWORK = {
  passphrase: 'Test SDF Network ; September 2015',
  horizon: 'https://horizon-testnet.stellar.org',
  rpc: 'https://soroban-testnet.stellar.org',
  faucet: 'https://friendbot.stellar.org',
  /** The account the faucet sends from. It is not a person. */
  faucetAddress: 'GAIH3ULLFQ4DGSECF2AR555KZ4KNDGEKN4AFI4SU2M7B43MGK3QJZNSR',
} as const;

export type Asset = { code: 'XLM'; issuer: null } | { code: string; issuer: string };

export const XLM: Asset = { code: 'XLM', issuer: null };

export interface KnownAsset {
  asset: Asset;
  goods: GoodsKey;
  name: string;
}

/** A token is its code and its issuer together. The code alone proves nothing. */
export const KNOWN: readonly KnownAsset[] = [
  { asset: XLM, goods: 'xlm', name: 'XLM' },
  {
    asset: { code: 'USDC', issuer: 'GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5' },
    goods: 'usdc',
    name: 'USDC',
  },
  {
    asset: { code: 'EURC', issuer: 'GB3Q6QDZYTHWT7E5PVS3W7FUT5GVAFC5KSZFFLPU25GO7VTC3NM2ZTVO' },
    goods: 'eurc',
    name: 'EURC',
  },
];

export const assetId = (asset: Asset): string =>
  asset.issuer === null ? 'native' : `${asset.code}:${asset.issuer}`;

export const sameAsset = (a: Asset, b: Asset): boolean => assetId(a) === assetId(b);

export const knownFor = (asset: Asset): KnownAsset | undefined =>
  KNOWN.find((known) => sameAsset(known.asset, asset));

/** Name for the real view. An unknown issuer is always called out, and always told apart. */
export const realName = (asset: Asset): string =>
  knownFor(asset)?.name ??
  `Unverified ${asset.code} from ${asset.issuer?.slice(0, 5)}…${asset.issuer?.slice(-5)}`;

/** Letters and digits that look alike in most fonts. */
const plainLook = (code: string): string =>
  code.toUpperCase().replace(/0/g, 'O').replace(/[1L]/g, 'I').replace(/5/g, 'S');

/** The token this one could be mistaken for, if another issuer made it. */
export const imitates = (asset: Asset): KnownAsset | undefined =>
  knownFor(asset)
    ? undefined
    : KNOWN.find((known) => plainLook(known.asset.code) === plainLook(asset.code));

export type ParsedToken =
  | { ok: true; asset: Asset & { issuer: string } }
  | { ok: false; at: 'code' }
  | { ok: false; at: 'issuer'; problem: AddressProblem };

/** Reads a code and an issuer. Also takes both at once, as CODE:ISSUER or CODE-ISSUER. */
export function parseToken(codeText: string, issuerText: string): ParsedToken {
  const [code, together] = codeText.trim().split(/\s*[:-]\s*/, 2) as [string, string?];
  if (!/^[A-Za-z0-9]{1,12}$/.test(code)) return { ok: false, at: 'code' };
  const issuer = parseAddress(issuerText.trim() || (together ?? ''));
  return issuer.ok
    ? { ok: true, asset: { code, issuer: issuer.address } }
    : { ok: false, at: 'issuer', problem: issuer.problem };
}
