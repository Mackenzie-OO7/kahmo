import { beforeAll, describe, expect, it } from 'vitest';
import { newPhrase } from '../src/keys/derive.ts';
import {
  addPasskey,
  changePin,
  createVault,
  DamagedVault,
  openEveryday,
  removePasskey,
  seal,
  unseal,
  verify,
  withPhrase,
  WrongPin,
  type VaultRecord,
} from '../src/keys/vault.ts';
import { fromUtf8, randomBytes, toBase64, utf8 } from '../src/lib/bytes.ts';

const phrase = newPhrase();
const everyday = 'pocket key and names';
const pin = { pin: '482915' };
let vault: VaultRecord;

beforeAll(async () => {
  vault = await createVault('482915', phrase, utf8(everyday));
});

const flip = (text: string) => (text[8] === 'A' ? 'B' : 'A') + text.slice(1);

describe('vault', () => {
  it('opens with the right PIN and gives back what went in', async () => {
    expect(fromUtf8((await openEveryday(vault, pin)).plain)).toBe(everyday);
    expect(await withPhrase(vault, pin, (text) => text)).toBe(phrase);
  });

  it('refuses a wrong PIN', async () => {
    await expect(openEveryday(vault, { pin: '482916' })).rejects.toThrow(WrongPin);
    await expect(verify(vault, { pin: '' })).rejects.toThrow(WrongPin);
  });

  it('stores nothing readable', () => {
    const stored = JSON.stringify(vault);
    for (const secret of [
      phrase,
      phrase.split(' ')[0]!,
      everyday,
      '482915',
      toBase64(utf8(phrase)),
    ])
      expect(stored).not.toContain(`"${secret}`);
    expect(stored).not.toContain(phrase);
  });

  it('gives the everyday key no way into the recovery phrase', async () => {
    const { key } = await openEveryday(vault, pin);
    await expect(unseal(key, 'main', vault.main)).rejects.toThrow();
    await expect(crypto.subtle.exportKey('raw', key)).rejects.toThrow();
  });

  it('notices boxes that were edited or swapped', async () => {
    const swapped = { ...vault, everyday: vault.main };
    await expect(openEveryday(swapped, pin)).rejects.toThrow(DamagedVault);
    const edited = { ...vault, main: { ...vault.main, data: flip(vault.main.data) } };
    await expect(withPhrase(edited, pin, () => 1)).rejects.toThrow(DamagedVault);
  });

  it('refuses a record that weakens the lock or would hang the page', async () => {
    for (const change of [{ m: 8 }, { t: 1 }, { m: 1 << 24 }, { t: 5000 }]) {
      const weak = { ...vault, kdf: { ...vault.kdf, ...change } };
      await expect(verify(weak, pin)).rejects.toThrow(DamagedVault);
    }
  });

  it('changes the PIN without touching the boxes', async () => {
    const next = await changePin(vault, pin, 'green tractor 9');
    expect(next.main).toEqual(vault.main);
    expect(next.kdf.salt).not.toBe(vault.kdf.salt);
    await expect(verify(next, pin)).rejects.toThrow(WrongPin);
    expect(await withPhrase(next, { pin: 'green tractor 9' }, (text) => text)).toBe(phrase);
  });

  it('opens with a passkey, and stops once it is removed', async () => {
    const secret = randomBytes(32);
    const added = await addPasskey(vault, pin, { id: 'id', salt: 'salt', secret });
    expect(fromUtf8((await openEveryday(added, { passkeySecret: secret })).plain)).toBe(everyday);
    await expect(verify(added, { passkeySecret: randomBytes(32) })).rejects.toThrow(WrongPin);
    await expect(verify(removePasskey(added), { passkeySecret: secret })).rejects.toThrow(
      DamagedVault,
    );
    await verify(added, pin);
  });

  it('never reuses an iv', async () => {
    const { key } = await openEveryday(vault, pin);
    const boxes = await Promise.all(Array.from({ length: 200 }, () => seal(key, 'x', utf8('a'))));
    expect(new Set(boxes.map((box) => box.iv)).size).toBe(200);
  });

  it('treats the same PIN typed on different keyboards as equal', async () => {
    const composed = await createVault('ọkụkọ 77'.normalize('NFC'), phrase, utf8('x'));
    await verify(composed, { pin: 'ọkụkọ 77'.normalize('NFD') });
  });
});
