import { afterEach, expect, it, vi } from 'vitest';
import { newPhrase } from '../src/keys/derive.ts';
import { browserCopyFile, type CopyFile } from '../src/state/copyFile.ts';
import { readNotes } from '../src/state/notes.ts';
import { makeWallet } from './helpers.ts';

const ADA = 'GA5WUJ54Z23KILLCUOUNAKTPBVZWKMQVO4O6EQ5GHLAERIMLLHNCSKYH';
const OBI = 'GCJOJQV2JK7RVRSD64WPIWETTAKIMJA3HC7MLZ3VURDQTWIWL27ZFMUJ';

const memoryCopy = () => {
  const copy = {
    works: true,
    text: '',
    allowed: true,
    choose: () => Promise.resolve(true),
    write: (text: string) => Promise.resolve(copy.allowed && Boolean((copy.text = text))),
  };
  return copy satisfies CopyFile;
};

it('puts every new name in the file by itself after the first copy', async () => {
  const copy = memoryCopy();
  const wallet = await makeWallet({ phrase: newPhrase(), copy });
  const inFile = async () =>
    (await readNotes(wallet.view.book!, copy.text)).people.map(({ name }) => name).sort();
  await wallet.savePerson(ADA, 'Ada');
  // Nothing is written before the user asked for a copy.
  expect(copy.text).toBe('');
  await wallet.saveCopy((text) => copy.write(text));
  await wallet.savePerson(OBI, 'Obi');
  await expect.poll(inFile).toEqual(['Ada', 'Obi']);
  await expect.poll(() => wallet.view.book!.newNames).toBe(0);
  // Quick changes one after another all end up in it.
  await Promise.all([wallet.savePerson(ADA, 'Ada B'), wallet.savePerson(OBI, 'Obi B')]);
  await expect.poll(inFile).toEqual(['Ada B', 'Obi B']);

  copy.allowed = false;
  await wallet.savePerson(ADA, 'Ada C');
  await expect.poll(() => wallet.view.book!.newNames).toBe(1);
  expect(await inFile()).toEqual(['Ada B', 'Obi B']);
});

afterEach(() => vi.unstubAllGlobals());

it('asks the browser again only after a tap, and takes no for an answer', async () => {
  let permission: PermissionState = 'prompt';
  let written = '';
  const requestPermission = vi.fn(() => Promise.resolve<PermissionState>('denied'));
  const handle = {
    queryPermission: () => Promise.resolve(permission),
    requestPermission,
    createWritable: () =>
      Promise.resolve({
        write: (text: string) => Promise.resolve(void (written = text)),
        close: () => Promise.resolve(),
      }),
  };
  const copy = browserCopyFile(
    { read: () => Promise.resolve(handle), write: () => Promise.resolve() },
    { showSaveFilePicker: () => Promise.reject(new DOMException('', 'AbortError')) },
  );
  const activation = { isActive: false };
  vi.stubGlobal('navigator', { userActivation: activation });
  expect(await copy.write('a')).toBe(false);
  expect(requestPermission).not.toHaveBeenCalled();
  activation.isActive = true;
  expect(await copy.write('a')).toBe(false);
  expect(await copy.write('a')).toBe(false);
  expect(requestPermission).toHaveBeenCalledTimes(1);
  permission = 'granted';
  expect(await copy.write('b')).toBe(true);
  expect(written).toBe('b');
  expect(await copy.choose('notebook.json')).toBe(false);
  // A deleted file must not break anything.
  handle.createWritable = () => Promise.reject(new DOMException('', 'NotFoundError'));
  expect(await copy.write('c')).toBe(false);
});

it('says so when the browser can not keep a file', async () => {
  const copy = browserCopyFile(
    { read: () => Promise.resolve(null), write: () => Promise.resolve() },
    {},
  );
  expect(copy.works).toBe(false);
  expect(await copy.write('a')).toBe(false);
});
