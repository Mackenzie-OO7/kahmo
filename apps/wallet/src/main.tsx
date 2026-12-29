import { createRoot } from 'react-dom/client';
import { Pocket, POOL_ID } from './pocket/pocket.ts';
import { Savings } from './savings/savings.ts';
import { browserCopyFile } from './state/copyFile.ts';
import { openDisk } from './state/disk.ts';
import { openSkins } from './state/skins.ts';
import { Wallet } from './state/wallet.ts';
import { createHorizon } from './stellar/horizon.ts';
import { App } from './ui/App.tsx';
import '@fontsource/podkova/400.css';
import '@fontsource/podkova/700.css';
import '@fontsource/stardos-stencil/700.css';
import '@fontsource/alegreya-sans/400.css';
import '@fontsource/alegreya-sans/700.css';
import '@fontsource/alegreya/500-italic.css';
import '@fontsource/bowlby-one/400.css';
import '@fontsource/caprasimo/400.css';
import '@fontsource/kreon/400.css';
import '@fontsource/kreon/700.css';
import './ui/base.css';
import './ui/timber/timber.css';
import './ui/sea/sea.css';
import './ui/skin/skin.css';

const LOOK = 'look';
const root = createRoot(document.getElementById('root')!);

try {
  const disk = await openDisk();
  // The look and the saved themes are kept in the open, so the lock screen can wear them.
  const skins = openSkins(await disk.readSkins().catch(() => null));
  const wallet = new Wallet({
    disk,
    copy: browserCopyFile(disk.copy),
    horizon: createHorizon(),
    poolId: POOL_ID,
    readTheme: () => localStorage.getItem(LOOK) ?? '',
    writeTheme: (theme) => localStorage.setItem(LOOK, theme),
    skins,
  });
  root.render(
    <App wallet={wallet} pocket={new Pocket(wallet, __SPP__)} savings={new Savings(wallet)} />,
  );
  // Asks the browser not to clear our storage when space runs low.
  void navigator.storage.persist?.();
} catch {
  root.render(
    <main className="gate">
      <h1>This page can not save anything</h1>
      <p>The browser refused storage. Private windows often do. Open it in a normal window.</p>
    </main>,
  );
}
