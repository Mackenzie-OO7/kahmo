import { describe, expect, it } from 'vitest';
import { BadTheme } from '@kahmo/disguise';
import { joinTheme } from '../library.ts';
import { joinFiles, openSkins } from '../src/state/skins.ts';
import { Wallet } from '../src/state/wallet.ts';
import { wornBy } from '../src/state/book.ts';
import { assetId, XLM } from '../src/stellar/network.ts';
import { makeWallet, memoryDisk, PIN } from './helpers.ts';

const PHRASE = 'illness spike retreat truth genius clock brain pass fit cave bargain toe';
const bakery = () => JSON.parse(joinTheme('themes', 'corner-bakery')) as Record<string, unknown>;

describe('saved themes', () => {
  it('are kept, worn, and still there next time', async () => {
    const disk = memoryDisk();
    const wallet = await makeWallet({ disk, phrase: PHRASE });
    await wallet.saveSkin(bakery(), true);
    expect(wallet.view.theme).toBe('timber');
    await wallet.setTheme('corner-bakery');
    expect(wallet.view.book!.theme).toBe('corner-bakery');

    const skins = openSkins(await disk.readSkins());
    const later = new Wallet({ ...wallet.tools, disk, skins, readTheme: () => 'corner-bakery' });
    await later.start();
    expect(later.view.theme).toBe('corner-bakery');
    await later.unlock({ pin: PIN });
    expect(later.view.theme).toBe('corner-bakery');
    const { theme } = later.view.skins[0]!;
    expect(wornBy(later.view.book!, assetId(XLM), theme)!.many).toBe('rolls');
  });

  it('fall back to the first look when they are gone, damaged or removed', async () => {
    const disk = memoryDisk();
    const wallet = await makeWallet({ disk, phrase: PHRASE });
    await wallet.saveSkin(bakery(), true);
    await wallet.setTheme('corner-bakery');
    const later = new Wallet({ ...wallet.tools, disk, readTheme: () => 'corner-bakery' });
    await later.start();
    expect(later.view.theme).toBe('timber');
    await later.unlock({ pin: PIN });
    expect(later.view.theme).toBe('timber');

    await wallet.dropSkin('corner-bakery');
    expect(wallet.view.theme).toBe('timber');
    expect(wallet.view.skins).toEqual([]);
    expect(openSkins([{ file: { ...bakery(), title: '<b>' }, library: true }, null, 7])).toEqual(
      [],
    );
    expect(openSkins('nonsense')).toEqual([]);
  });

  it('never replace one that came from somewhere else', async () => {
    const wallet = await makeWallet({ phrase: PHRASE });
    await wallet.saveSkin(bakery(), false);
    await expect(wallet.saveSkin(bakery(), true)).rejects.toThrow(BadTheme);
    await wallet.saveSkin({ ...bakery(), title: 'My Bakery' }, false);
    expect(wallet.view.skins.map(({ skin }) => skin.title)).toEqual(['My Bakery']);
  });

  it('go away with everything else when the device is erased', async () => {
    const disk = memoryDisk();
    const wallet = await makeWallet({ disk, phrase: PHRASE });
    await wallet.saveSkin(bakery(), true);
    await wallet.setTheme('corner-bakery');
    await wallet.erase();
    expect(wallet.view).toMatchObject({ phase: 'new', theme: 'timber', skins: [] });
    expect(disk.skins).toEqual([]);
  });

  it('stop at a number that no one needs', async () => {
    const wallet = await makeWallet({ phrase: PHRASE });
    for (let i = 0; i < 24; i++) await wallet.saveSkin({ ...bakery(), id: `shop-${i}` }, false);
    await expect(wallet.saveSkin(bakery(), false)).rejects.toThrow('24 is the most');
  });
});

describe('picked files', () => {
  const json = (text: string, name = 'theme.json') => new File([text], name);
  it('need exactly one theme.json that can be read', async () => {
    await expect(joinFiles([])).rejects.toThrow('Pick one theme.json');
    await expect(joinFiles([json('{}'), json('{}', 'b.json')])).rejects.toThrow('Pick one');
    await expect(joinFiles([json('{"id": ')])).rejects.toThrow('missing comma');
    await expect(joinFiles([json('null')])).rejects.toThrow('not a theme file');
    await expect(joinFiles([json(' '.repeat(1_600_000))])).rejects.toThrow('too big');
  });
  it('are joined, and a picture beside the file wins over one inside it', async () => {
    const joined = await joinFiles([
      json('{"files":{"a.svg":"old","b.svg":"b"}}'),
      json('new', 'a.svg'),
    ]);
    expect(joined).toEqual({ files: { 'a.svg': 'new', 'b.svg': 'b' } });
  });
});
