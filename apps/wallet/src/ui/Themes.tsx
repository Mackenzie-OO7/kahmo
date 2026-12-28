import { useCallback, useEffect, useRef, useState } from 'react';
import { BadTheme, themes, type Skin } from '@kahmo/disguise';
import { joinFiles, wearable, type Saved } from '../state/skins.ts';
import { useApp, useSkin, useView } from './app.ts';
import { pictureOf } from './Drawing.tsx';
import { Field, Heading, Say } from './parts.tsx';
import { wear } from './skin/dress.ts';

/** How many the marketplace fetches at a time. */
const PAGE = 9;

const reason = (problem: unknown): string =>
  problem instanceof BadTheme ? problem.message : 'That did not work. Nothing changed.';

/** Every theme on this device, in one list. */
export function MyThemes() {
  const { wallet, go } = useApp();
  const { theme, skins } = useView();
  const skin = useSkin();
  const [said, setSaid] = useState<string | null>(null);
  const picker = useRef<HTMLDivElement>(null);
  const drop = (gone: Skin) => {
    wallet.dropSkin(gone.id).then(
      () => {
        setSaid(`${gone.title} is removed.`);
        // The button is gone now, so the focus needs somewhere to go.
        picker.current?.querySelector('select')?.focus();
      },
      (problem: unknown) => setSaid(reason(problem)),
    );
  };
  return (
    <div className="my-themes" ref={picker}>
      <Field label="My themes" help="What this app looks like to anyone who sees your screen.">
        {({ id, describedBy }) => (
          <select
            id={id}
            aria-describedby={describedBy}
            value={theme}
            onChange={(event) => {
              setSaid(null);
              void wallet.setTheme(event.target.value);
            }}
          >
            {(['timber', 'sea'] as const).map((own) => (
              <option key={own} value={own}>
                {themes[own].words.title}
              </option>
            ))}
            {skins.map(({ skin: saved }) => (
              <option key={saved.id} value={saved.id}>
                {saved.title}
              </option>
            ))}
          </select>
        )}
      </Field>
      <div className="buttons">
        <button type="button" onClick={() => go('themes')}>
          Marketplace
        </button>
        {skin && (
          <button type="button" onClick={() => drop(skin)}>
            Remove {skin.title}
          </button>
        )}
      </div>
      <Say>{said}</Say>
    </div>
  );
}

/** A small piece of a theme's front page, in its own colours and letters. */
function Swatch({ skin }: { skin: Skin }) {
  return (
    <div className="swatch" aria-hidden="true" {...wear(skin)}>
      <p className="sign">{skin.title}</p>
      <ul className="shelves">
        {(['usdc', 'eurc', 'xlm'] as const).map((art, i) => (
          <li key={art}>
            <img className="load" src={pictureOf(skin, art)} alt="" />
            <p className="ticket">
              <b>{[24, 7, 130][i]}</b>{' '}
              <span>{[skin.goods.main, skin.goods.second, skin.goods.fuel][i]!.many}</span>
            </p>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Offer({ offer }: { offer: Saved }) {
  const { wallet } = useApp();
  const { theme, skins } = useView();
  const [error, setError] = useState<string | null>(null);
  const { skin, file, library } = offer;
  const mine = skins.find((saved) => saved.skin.id === skin.id && saved.library === library);
  const newer = mine && JSON.stringify(mine.file) !== JSON.stringify(file);
  const on = theme === skin.id && Boolean(mine) && !newer;
  const act = () => {
    if (on) return;
    setError(null);
    const work = mine && !newer ? wallet.setTheme(skin.id) : wallet.saveSkin(file, library);
    work.catch((problem: unknown) => setError(reason(problem)));
  };
  return (
    <li className="offer">
      <Swatch skin={skin} />
      <h2>{skin.title}</h2>
      <p>{skin.about}</p>
      <p>
        <small>Made by {skin.by}</small>
      </p>
      <div className="buttons">
        {/* One button that changes its words, so the focus stays where it is. */}
        <button type="button" aria-disabled={on} onClick={act}>
          {on ? 'On now' : newer ? 'Save the new version' : mine ? 'Use it' : 'Save to My themes'}
          <span className="sr"> {skin.title}</span>
        </button>
      </div>
      <Say>{mine && !newer && !on ? 'Saved. It is in My themes.' : null}</Say>
      <Say urgent>{error}</Say>
    </li>
  );
}

async function get(path: string): Promise<unknown> {
  const response = await fetch(path);
  if (!response.ok) throw new Error(`no ${path}`);
  return response.json();
}

/** Themes anyone can save. They come from the app's own address, so nobody else hears of it. */
export function Marketplace() {
  const { go } = useApp();
  const [ids, setIds] = useState<readonly string[]>([]);
  const [offers, setOffers] = useState<readonly Saved[]>([]);
  const [asked, setAsked] = useState(0);
  const [state, setState] = useState<'busy' | 'ready' | 'failed'>('busy');

  const more = useCallback(async (from: number, known: readonly string[] | null) => {
    setState('busy');
    try {
      const all = known ?? ((await get('/themes/index.json')) as string[]);
      const next = await Promise.all(
        all.slice(from, from + PAGE).map(async (id) => {
          const file = await get(`/themes/${id}.json`);
          try {
            return [wearable({ file, library: true })];
          } catch {
            return [];
          }
        }),
      );
      setIds(all);
      setOffers((old) => [...(from ? old : []), ...next.flat()]);
      setAsked(from + PAGE);
      setState('ready');
    } catch {
      setState('failed');
    }
  }, []);
  useEffect(() => {
    void more(0, null);
  }, [more]);

  return (
    <>
      <Heading>Marketplace</Heading>
      <p>Save a theme here, then pick it under My themes in the settings.</p>
      <Say>{state === 'busy' ? 'One moment' : null}</Say>
      <Say urgent>{state === 'failed' ? 'The marketplace did not answer.' : null}</Say>
      <ul className="offers">
        {offers.map((offer) => (
          <Offer key={offer.skin.id} offer={offer} />
        ))}
      </ul>
      <div className="buttons">
        {state === 'failed' && (
          <button type="button" onClick={() => void more(asked, asked ? ids : null)}>
            Try again
          </button>
        )}
        {state === 'ready' && asked < ids.length && (
          <button type="button" onClick={() => void more(asked, ids)}>
            Show more
          </button>
        )}
      </div>
      <OwnTheme starter={ids[0]} />
      <div className="buttons">
        <button type="button" onClick={() => go('settings')}>
          Back
        </button>
      </div>
    </>
  );
}

/** A theme from the user's own files. It is shown first, and only saved when they say so. */
function OwnTheme({ starter }: { starter: string | undefined }) {
  const picker = useRef<HTMLInputElement>(null);
  const [offer, setOffer] = useState<Saved | null>(null);
  const [error, setError] = useState<string | null>(null);
  const open = async (files: readonly File[]) => {
    setError(null);
    setOffer(null);
    try {
      setOffer(wearable({ file: await joinFiles(files), library: false }));
    } catch (problem) {
      setError(reason(problem));
    }
  };
  return (
    <section className="own">
      <h2>Your own theme</h2>
      <p>
        A theme is a theme.json file with the words and colours, and its pictures. Yours stays on
        this device. To share it with everyone, open a pull request that adds it to the themes
        folder.
      </p>
      <div className="buttons">
        <button type="button" onClick={() => picker.current?.click()}>
          Open my theme
        </button>
        {starter && (
          <a className="button" href={`/themes/${starter}.json`} download="theme.json">
            Get one to start from
          </a>
        )}
        <input
          ref={picker}
          type="file"
          accept=".json,.svg,.png,.webp,.jpg,.jpeg"
          multiple
          hidden
          onChange={(event) => {
            const files = [...(event.target.files ?? [])];
            // Lets the same files be picked again.
            event.target.value = '';
            if (files.length > 0) void open(files);
          }}
        />
      </div>
      <Say urgent>{error}</Say>
      {offer && (
        <ul className="offers">
          <Offer offer={offer} />
        </ul>
      )}
    </section>
  );
}
