import { argon2idAsync } from '@noble/hashes/argon2.js';
import {
  fromBase64,
  fromUtf8,
  randomBytes,
  toBase64,
  utf8,
  wipe,
  type Bytes,
} from '../lib/bytes.ts';

/** OWASP's minimum for Argon2id: 19 MiB, 2 passes, 1 lane. */
export const KDF = { m: 19456, t: 2, p: 1 } as const;

export interface Sealed {
  iv: string;
  data: string;
}

export interface VaultRecord {
  v: 1;
  kdf: { m: number; t: number; p: number; salt: string };
  /** The master key, locked by the PIN. */
  pin: Sealed;
  /** The master key, locked by a passkey, when the user has added one. */
  passkey?: { id: string; salt: string; sealed: Sealed };
  /** The recovery phrase. Opened for one action at a time. */
  main: Sealed;
  /** Pocket key, codename secret and addresses. Open while the app is unlocked. */
  everyday: Sealed;
}

export class WrongPin extends Error {
  constructor() {
    super('wrong pin');
    this.name = 'WrongPin';
  }
}

export class DamagedVault extends Error {
  constructor() {
    super('damaged vault');
    this.name = 'DamagedVault';
  }
}

const label = (purpose: string): Bytes => utf8(`kahmo/v1/${purpose}`);

export async function seal(key: CryptoKey, purpose: string, plain: Uint8Array): Promise<Sealed> {
  const iv = randomBytes(12);
  const params = { name: 'AES-GCM', iv, additionalData: label(purpose) };
  const data = await crypto.subtle.encrypt(params, key, plain as Bytes);
  return { iv: toBase64(iv), data: toBase64(new Uint8Array(data)) };
}

export async function unseal(key: CryptoKey, purpose: string, box: Sealed): Promise<Uint8Array> {
  const params = { name: 'AES-GCM', iv: fromBase64(box.iv), additionalData: label(purpose) };
  return new Uint8Array(await crypto.subtle.decrypt(params, key, fromBase64(box.data)));
}

const aesKey = (raw: Uint8Array): Promise<CryptoKey> =>
  crypto.subtle.importKey('raw', raw as Bytes, 'AES-GCM', false, ['encrypt', 'decrypt']);

async function pinKey(pin: string, kdf: VaultRecord['kdf']): Promise<CryptoKey> {
  const { m, t, p, salt } = kdf;
  // A damaged or edited record must not be able to weaken the lock or hang the page.
  if (m < KDF.m || t < KDF.t || p !== 1 || m > 1 << 20 || t > 10) throw new DamagedVault();
  const secret = utf8(pin.normalize('NFKC'));
  const raw = await argon2idAsync(secret, fromBase64(salt), { m, t, p, dkLen: 32 });
  wipe(secret);
  const key = await aesKey(raw);
  wipe(raw);
  return key;
}

type Box = 'main' | 'everyday' | 'notes';

async function boxKey(master: Uint8Array, purpose: Box): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey('raw', master as Bytes, 'HKDF', false, ['deriveKey']);
  const params = { name: 'HKDF', hash: 'SHA-256', salt: utf8('kahmo'), info: label(purpose) };
  const shape = { name: 'AES-GCM', length: 256 };
  return crypto.subtle.deriveKey(params, base, shape, false, ['encrypt', 'decrypt']);
}

/** Locks the names file. It comes from the recovery phrase, so any device with the phrase can open it. */
export const notesKey = (secret: Uint8Array): Promise<CryptoKey> => boxKey(secret, 'notes');

export async function createVault(
  pin: string,
  phrase: string,
  everyday: Uint8Array,
): Promise<VaultRecord> {
  const master = randomBytes(32);
  try {
    const kdf = { ...KDF, salt: toBase64(randomBytes(16)) };
    return {
      v: 1,
      kdf,
      pin: await seal(await pinKey(pin, kdf), 'pin', master),
      main: await seal(await boxKey(master, 'main'), 'main', utf8(phrase)),
      everyday: await seal(await boxKey(master, 'everyday'), 'everyday', everyday),
    };
  } finally {
    wipe(master);
  }
}

export type Unlock = { pin: string } | { passkeySecret: Uint8Array };

async function openMaster(vault: VaultRecord, how: Unlock): Promise<Uint8Array> {
  if (vault.v !== 1) throw new DamagedVault();
  if ('passkeySecret' in how) {
    if (!vault.passkey) throw new DamagedVault();
    const key = await boxKey(how.passkeySecret, 'everyday');
    return unseal(key, 'passkey', vault.passkey.sealed).catch(() => {
      throw new WrongPin();
    });
  }
  const key = await pinKey(how.pin, vault.kdf);
  return unseal(key, 'pin', vault.pin).catch(() => {
    throw new WrongPin();
  });
}

async function openBox(vault: VaultRecord, how: Unlock, box: 'main' | 'everyday') {
  const master = await openMaster(vault, how);
  try {
    const key = await boxKey(master, box);
    const plain = await unseal(key, box, vault[box]).catch(() => {
      throw new DamagedVault();
    });
    return { key, plain };
  } finally {
    wipe(master);
  }
}

/** Opens the everyday box. The key it returns can only reseal everyday data. */
export const openEveryday = (vault: VaultRecord, how: Unlock) => openBox(vault, how, 'everyday');

/** Opens the recovery phrase for one action. The phrase must not be stored by `use`. */
export async function withPhrase<T>(
  vault: VaultRecord,
  how: Unlock,
  use: (phrase: string) => Promise<T> | T,
): Promise<T> {
  const { plain } = await openBox(vault, how, 'main');
  try {
    return await use(fromUtf8(plain));
  } finally {
    wipe(plain);
  }
}

/** Checks a PIN or passkey without keeping anything it opens. Used by the peek. */
export async function verify(vault: VaultRecord, how: Unlock): Promise<void> {
  wipe(await openMaster(vault, how));
}

export async function changePin(
  vault: VaultRecord,
  how: Unlock,
  newPin: string,
): Promise<VaultRecord> {
  const master = await openMaster(vault, how);
  try {
    const kdf = { ...KDF, salt: toBase64(randomBytes(16)) };
    return { ...vault, kdf, pin: await seal(await pinKey(newPin, kdf), 'pin', master) };
  } finally {
    wipe(master);
  }
}

export async function addPasskey(
  vault: VaultRecord,
  how: Unlock,
  passkey: { id: string; salt: string; secret: Uint8Array },
): Promise<VaultRecord> {
  const master = await openMaster(vault, how);
  try {
    const sealed = await seal(await boxKey(passkey.secret, 'everyday'), 'passkey', master);
    return { ...vault, passkey: { id: passkey.id, salt: passkey.salt, sealed } };
  } finally {
    wipe(master);
  }
}

export function removePasskey(vault: VaultRecord): VaultRecord {
  const { passkey: _removed, ...rest } = vault;
  return rest;
}
