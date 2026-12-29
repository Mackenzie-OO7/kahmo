import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { Pocket } from '../pocket/pocket.ts';
import { USDC } from '../savings/contracts.ts';
import type { Savings } from '../savings/savings.ts';
import { claimTab } from '../state/tab.ts';
import type { Wallet } from '../state/wallet.ts';
import { holdingOf } from '../stellar/payment.ts';
import {
  AppContext,
  useApp,
  useSkin,
  useTheme,
  useView,
  wordsOf,
  type About,
  type AppTools,
  type Place,
} from './app.ts';
import { CratePage } from './Crates.tsx';
import { GoodsPage } from './Goods.tsx';
import { Home } from './Home.tsx';
import { CodeForm, Heading, Say } from './parts.tsx';
import { People, PocketPage, Receive, Settings } from './Pages.tsx';
import { Send } from './Send.tsx';
import { SavingsPage } from './Savings.tsx';
import { Setup } from './Setup.tsx';
import { putOn } from './skin/dress.ts';
import { Marketplace } from './Themes.tsx';

interface Props {
  wallet: Wallet;
  pocket: Pocket;
  savings: Savings;
}

export function App({ wallet, pocket, savings }: Props) {
  const [place, setPlace] = useState<Place>('home');
  const [about, setAbout] = useState<About>({});
  const [peeking, setPeeking] = useState(false);
  const [tab, setTab] = useState<'asking' | 'ours' | 'taken'>('asking');

  const claim = useCallback(
    async (takeOver: boolean) => {
      const lost = () => {
        void pocket.close();
        wallet.lock();
        setTab('taken');
      };
      const ours = await claimTab(takeOver, lost);
      setTab(ours ? 'ours' : 'taken');
      if (ours) await wallet.start();
    },
    [wallet, pocket],
  );
  const claimed = useRef(false);
  useEffect(() => {
    if (claimed.current) return;
    claimed.current = true;
    void claim(false);
  }, [claim]);

  // The back button moves between pages. The address in the bar never says where you are.
  useEffect(() => {
    const back = (event: PopStateEvent) => setPlace((event.state as Place | null) ?? 'home');
    addEventListener('popstate', back);
    return () => removeEventListener('popstate', back);
  }, []);

  const tools = useMemo<AppTools>(
    () => ({
      wallet,
      pocket,
      savings,
      askToPeek: () => setPeeking(true),
      about,
      go: (next, what = {}) => {
        setAbout(what);
        history.pushState(next, '');
        setPlace(next);
        scrollTo(0, 0);
      },
    }),
    [wallet, pocket, savings, about],
  );

  return (
    <AppContext value={tools}>
      {tab === 'taken' ? (
        <Taken onTake={() => void claim(true)} />
      ) : (
        <Inside
          place={place}
          setPlace={setPlace}
          peeking={peeking}
          stopPeeking={() => setPeeking(false)}
        />
      )}
    </AppContext>
  );
}

function Taken({ onTake }: { onTake: () => void }) {
  const theme = wordsOf(useView());
  useScene();
  return (
    <main className="gate">
      <Heading>{theme.words.title}</Heading>
      <p>{theme.words.otherTab}</p>
      <div className="buttons">
        <button type="button" className="main" onClick={onTake}>
          {theme.words.useHere}
        </button>
      </div>
    </main>
  );
}

/** Puts the look on the page itself, and a harmless name on the tab. */
function useScene() {
  const { theme, skins, phase } = useView();
  const skin = useSkin();
  // Before the first paint, so the page is never seen in the wrong look.
  useLayoutEffect(() => {
    putOn(skin, theme);
    document.title = phase === 'new' ? 'Kahmo' : wordsOf({ theme, skins }).words.title;
    const icon = document.querySelector('link[rel=icon]');
    icon?.setAttribute('href', skin ? skin.pictures.icon : `/${theme}.svg`);
    const app = document.querySelector('link[rel=manifest]');
    // A saved theme has no such file. Then the browser goes by the tab's name and icon.
    if (skin) app?.removeAttribute('href');
    else app?.setAttribute('href', `/${theme}.webmanifest`);
    const color = getComputedStyle(document.documentElement).getPropertyValue('--bar').trim();
    document.querySelector('meta[name=theme-color]')?.setAttribute('content', color);
  }, [theme, skins, skin, phase]);
}

function Inside(props: {
  place: Place;
  setPlace: (place: Place) => void;
  peeking: boolean;
  stopPeeking: () => void;
}) {
  const { place, setPlace, peeking, stopPeeking } = props;
  const { wallet, pocket, savings } = useApp();
  const view = useView();
  useScene();

  // Real details go away after their time, and at once when the page is out of sight.
  // Losing focus alone is fine: people compare an address with another window.
  useEffect(() => {
    if (!view.realUntil) return;
    const timer = setTimeout(() => wallet.hide(), Math.max(0, view.realUntil - Date.now()));
    const hide = () => wallet.hide();
    const left = () => document.hidden && wallet.hide();
    document.addEventListener('visibilitychange', left);
    addEventListener('pagehide', hide);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', left);
      removeEventListener('pagehide', hide);
    };
  }, [view.realUntil, wallet]);

  const open = view.phase === 'open';
  const minutes = view.book?.lockAfter;
  useEffect(() => {
    if (!open || !minutes) return;
    let last = Date.now();
    const touch = () => void (last = Date.now());
    const check = () => {
      // Never in the middle of a private movement. The clock keeps running.
      if (Date.now() - last > minutes * 60_000 && !pocket.view.step) {
        void pocket.close();
        wallet.lock();
      }
    };
    const timer = setInterval(check, 5000);
    const events = ['pointerdown', 'keydown', 'wheel', 'touchmove'] as const;
    for (const name of events) addEventListener(name, touch, { passive: true });
    document.addEventListener('visibilitychange', check);
    return () => {
      clearInterval(timer);
      for (const name of events) removeEventListener(name, touch);
      document.removeEventListener('visibilitychange', check);
    };
  }, [open, minutes, wallet, pocket]);

  // New activity shows up by itself while the page is in front.
  useEffect(() => {
    if (!open) return;
    void wallet.refresh();
    const again = () => void (!document.hidden && wallet.refresh());
    const timer = setInterval(again, 20_000);
    document.addEventListener('visibilitychange', again);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', again);
    };
  }, [open, wallet]);

  // Looked up once after unlocking, and not at all for someone who never put anything aside.
  const maySave =
    open && view.book?.saves !== false && Boolean(view.account && holdingOf(view.account, USDC));
  useEffect(() => {
    if (maySave) void savings.refresh().catch(() => undefined);
  }, [maySave, savings]);

  if (view.phase === 'starting') return <main className="gate" aria-busy="true" />;
  if (view.phase === 'new')
    return (
      <main className="page">
        <Setup />
      </main>
    );
  if (view.phase === 'locked') return <Lock />;
  return (
    <>
      <Frame place={place} />
      <main className="page" id="main">
        <PlacePage key={place} place={place} setPlace={setPlace} />
      </main>
      {peeking && <Peek onDone={stopPeeking} />}
    </>
  );
}

function PlacePage({ place, setPlace }: { place: Place; setPlace: (place: Place) => void }) {
  const { go } = useApp();
  switch (place) {
    case 'people':
      return <People />;
    case 'pocket':
      return <PocketPage onPeople={() => go('people')} />;
    case 'settings':
      return <Settings />;
    case 'themes':
      return <Marketplace />;
    case 'crate':
      return <CratePage />;
    case 'savings':
      return <SavingsPage />;
    case 'goods':
      return <GoodsPage />;
    case 'receive':
      return <Receive />;
    case 'send':
      return <Send way="send" onBack={() => setPlace('home')} onPeople={() => go('people')} />;
    default:
      return <Home />;
  }
}

function Lock() {
  const { wallet } = useApp();
  const { words } = useTheme();
  return (
    <main className="gate">
      <Heading>{words.title}</Heading>
      <CodeForm action={words.open} onAnswer={(how) => wallet.unlock(how)} />
    </main>
  );
}

function Frame({ place }: { place: Place }) {
  const { wallet, pocket, askToPeek, go } = useApp();
  const { realUntil } = useView();
  const { words } = useTheme();
  const places: [Place, string][] = [
    ['home', words.home],
    ['pocket', words.pocket],
    ['people', words.people],
    ['settings', words.settings],
  ];
  return (
    <>
      <a className="skip" href="#main">
        Skip to the page
      </a>
      <header className="bar">
        <p className="fascia" aria-hidden="true">
          {words.title}
        </p>
        <div className="tools">
          {realUntil ? (
            <button type="button" className="hide" onClick={() => wallet.hide()}>
              Cover it up
            </button>
          ) : (
            <button type="button" onClick={askToPeek}>
              Look underneath
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              void pocket.close();
              wallet.lock();
            }}
          >
            {words.lock}
          </button>
        </div>
        <Say>{realUntil ? 'Real details are showing.' : ''}</Say>
      </header>
      <nav className="places" aria-label="Pages">
        <ul>
          {places.map(([id, label]) => (
            <li key={id}>
              <button
                type="button"
                aria-current={place === id ? 'page' : undefined}
                onClick={() => go(id)}
              >
                {label}
              </button>
            </li>
          ))}
        </ul>
      </nav>
    </>
  );
}

/** Asks who is looking. A real dialog, so the keyboard stays inside and Escape closes it. */
function Peek({ onDone }: { onDone: () => void }) {
  const { wallet } = useApp();
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => dialog.current?.showModal(), []);
  return (
    <dialog ref={dialog} className="peek" aria-labelledby="peek" onClose={onDone}>
      <h2 id="peek">Look underneath</h2>
      <CodeForm
        action="Look"
        onAnswer={async (how) => {
          await wallet.peek(how);
          dialog.current?.close();
        }}
      >
        <button type="button" onClick={() => dialog.current?.close()}>
          Not now
        </button>
      </CodeForm>
    </dialog>
  );
}
