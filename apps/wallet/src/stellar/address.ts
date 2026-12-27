import { StrKey } from '@stellar/stellar-sdk/base';

export type AddressProblem = 'empty' | 'secret' | 'contract' | 'shared' | 'invalid';

export type ParsedAddress = { ok: true; address: string } | { ok: false; problem: AddressProblem };

/** Reads a pasted address. A secret key gets its own answer so the app can warn and clear it. */
export function parseAddress(input: string): ParsedAddress {
  const text = input.replace(/\s+/g, '').toUpperCase();
  if (!text) return { ok: false, problem: 'empty' };
  if (StrKey.isValidEd25519PublicKey(text)) return { ok: true, address: text };
  if (StrKey.isValidEd25519SecretSeed(text)) return { ok: false, problem: 'secret' };
  if (StrKey.isValidContract(text)) return { ok: false, problem: 'contract' };
  if (StrKey.isValidMed25519PublicKey(text)) return { ok: false, problem: 'shared' };
  return { ok: false, problem: 'invalid' };
}
