import { fromBase64, randomBytes, toBase64, type Bytes } from '../lib/bytes.ts';

/**
 * Fingerprint or face unlock. The passkey's PRF extension gives the same 32 secret bytes
 * each time, and only after the device has checked the person. Nothing is sent anywhere.
 */
export interface PasskeyRef {
  id: string;
  salt: string;
}

export class PasskeyRefused extends Error {
  constructor() {
    super('passkey refused');
    this.name = 'PasskeyRefused';
  }
}

const TIMEOUT = 60_000;

export async function passkeyPossible(): Promise<boolean> {
  if (!('PublicKeyCredential' in globalThis)) return false;
  return PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable().catch(() => false);
}

function secretFrom(credential: Credential | null): Uint8Array | null {
  if (!(credential instanceof PublicKeyCredential)) return null;
  const first = credential.getClientExtensionResults().prf?.results?.first;
  if (!first) return null;
  const bytes = ArrayBuffer.isView(first)
    ? new Uint8Array(first.buffer, first.byteOffset, first.byteLength)
    : new Uint8Array(first);
  return bytes.length === 32 ? bytes : null;
}

export async function readPasskey(ref: PasskeyRef): Promise<Uint8Array> {
  const credential = await navigator.credentials
    .get({
      publicKey: {
        challenge: randomBytes(32),
        allowCredentials: [{ type: 'public-key', id: fromBase64(ref.id) }],
        userVerification: 'required',
        timeout: TIMEOUT,
        extensions: { prf: { eval: { first: fromBase64(ref.salt) } } },
      },
    })
    .catch(() => null);
  const secret = secretFrom(credential);
  if (!secret) throw new PasskeyRefused();
  return secret;
}

/** Makes a passkey. `label` is what the device shows, so it must not name a wallet. */
export async function makePasskey(label: string): Promise<PasskeyRef & { secret: Uint8Array }> {
  const salt: Bytes = randomBytes(32);
  const credential = await navigator.credentials
    .create({
      publicKey: {
        rp: { name: label },
        user: { id: randomBytes(16), name: label, displayName: label },
        challenge: randomBytes(32),
        pubKeyCredParams: [
          { type: 'public-key', alg: -8 },
          { type: 'public-key', alg: -7 },
          { type: 'public-key', alg: -257 },
        ],
        authenticatorSelection: {
          authenticatorAttachment: 'platform',
          residentKey: 'discouraged',
          userVerification: 'required',
        },
        timeout: TIMEOUT,
        extensions: { prf: { eval: { first: salt } } },
      },
    })
    .catch(() => null);
  if (!(credential instanceof PublicKeyCredential)) throw new PasskeyRefused();
  const ref = { id: toBase64(new Uint8Array(credential.rawId)), salt: toBase64(salt) };
  // Some devices only answer when the passkey is used, not when it is made.
  return { ...ref, secret: secretFrom(credential) ?? (await readPasskey(ref)) };
}
