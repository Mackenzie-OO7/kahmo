import { keccak_256 } from '@noble/hashes/sha3.js';
import { utf8 } from '../lib/bytes.ts';

/** Another chain that Circle can deliver USDC to. Testnets only, like the rest of the app. */
export interface Chain {
  /** The number Circle gave it. */
  domain: number;
  name: string;
  /** What it goes by in the disguise. It starts with the same letter, to make it easy to find. */
  place: string;
}

/** From developers.circle.com/cctp/concepts/supported-chains-and-domains. */
export const CHAINS: readonly Chain[] = [
  { domain: 0, name: 'Ethereum Sepolia', place: 'Ellerby' },
  { domain: 6, name: 'Base Sepolia', place: 'Basford' },
  { domain: 3, name: 'Arbitrum Sepolia', place: 'Arbury' },
  { domain: 2, name: 'OP Sepolia', place: 'Oxley' },
  { domain: 7, name: 'Polygon Amoy', place: 'Polden' },
  { domain: 1, name: 'Avalanche Fuji', place: 'Aveley' },
  { domain: 26, name: 'Arc Testnet', place: 'Arcford' },
];

/** The same address can exist on every chain, so the chain is part of who someone is. */
export interface Destination {
  chain: Chain;
  address: string;
}

/** Writes the letters of an address in the capitals that EIP-55 uses as a checksum. */
export function withChecksum(address: string): string {
  const letters = address.slice(2).toLowerCase();
  const hash = keccak_256(utf8(letters));
  const digit = (at: number) => (hash[at >> 1]! >> (at % 2 ? 0 : 4)) & 15;
  return `0x${[...letters].map((letter, at) => (digit(at) > 7 ? letter.toUpperCase() : letter)).join('')}`;
}

export type ParsedForeign =
  { ok: true; address: string } | { ok: false; problem: 'secret' | 'invalid' };

/** Whether someone is typing an address from another chain rather than a Stellar one. */
export const looksForeign = (input: string): boolean => /^\s*0x/i.test(input);

/** Reads a pasted address from another chain. A private key gets its own answer, so it can be cleared. */
export function parseForeign(input: string): ParsedForeign {
  const text = input.replace(/\s+/g, '').replace(/^0x/i, '');
  if (/^[0-9a-f]{64}$/i.test(text)) return { ok: false, problem: 'secret' };
  if (!/^[0-9a-f]{40}$/i.test(text) || /^0+$/.test(text)) return { ok: false, problem: 'invalid' };
  const address = withChecksum(`0x${text}`);
  // Only one kind of letter means that whoever wrote it left the checksum out.
  const unchecked = text === text.toLowerCase() || text === text.toUpperCase();
  return unchecked || address === `0x${text}`
    ? { ok: true, address }
    : { ok: false, problem: 'invalid' };
}

/** How the book names someone on another chain, such as "6:0x52908400098527886E0F7030069857D2E4169EE7". */
export const abroadId = ({ chain, address }: Destination): string => `${chain.domain}:${address}`;

export function readAbroad(id: string): Destination | null {
  const [, domain, address] = /^(\d+):(0x[0-9A-Fa-f]{40})$/.exec(id) ?? [];
  const chain = CHAINS.find((one) => String(one.domain) === domain);
  return chain && address && withChecksum(address) === address ? { chain, address } : null;
}

export const isAbroad = (id: string): boolean => readAbroad(id) !== null;
