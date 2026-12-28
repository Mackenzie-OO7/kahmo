import { useRef, useState } from 'react';
import { petNeed } from '../state/pet.ts';
import { explain, useApp, useSkin, useTheme, useView } from './app.ts';
import { Say } from './parts.tsx';
import { saveNames } from './saveNames.ts';
import { Turtle } from './sea/turtle.tsx';
import { Dog } from './timber/dog.tsx';

/** Sleeps until something needs the user. Then it says what, with one button to sort it out. */
export function Pet() {
  const { wallet, go } = useApp();
  const { book, account, theme: scene } = useView();
  const skin = useSkin();
  const theme = useTheme();
  const { words } = theme;
  const corner = useRef<HTMLElement>(null);
  const [said, setSaid] = useState<string | null>(null);
  const need = petNeed(book!, account!);
  const mood = need?.kind ?? 'asleep';

  const copy = () => {
    saveNames(wallet).then(
      (how) => {
        if (!how) return;
        setSaid(how === 'kept' ? words.copyKept : words.copySaved);
        // The button is gone now, so the focus needs somewhere to go.
        corner.current?.focus();
      },
      (error: unknown) => setSaid(explain(error, theme)),
    );
  };
  const fix = {
    pocket: { label: words.pocket, run: () => go('pocket') },
    fees: { label: words.receive, run: () => go('receive') },
    names: { label: words.copySave, run: copy },
    held: { label: words.manage, run: () => go('goods') },
    // Only time helps here, and the wallet is already asking.
    payment: null,
    asleep: null,
  }[mood];
  const line =
    need?.kind === 'held'
      ? words.pet.held.replace('{goods}', () => theme.token(need.asset).many)
      : words.pet[mood];

  return (
    <section className={`pet ${mood}`} aria-label={words.pet.name} ref={corner} tabIndex={-1}>
      {skin ? (
        <img
          className="animal"
          src={mood === 'asleep' ? skin.pictures.petAsleep : skin.pictures.petAwake}
          alt=""
        />
      ) : scene === 'timber' ? (
        <Dog mood={mood} />
      ) : (
        <Turtle mood={mood} />
      )}
      <div>
        <Say>{said && mood === 'asleep' ? said : line}</Say>
        {fix && (
          <button type="button" onClick={fix.run}>
            {fix.label}
          </button>
        )}
      </div>
    </section>
  );
}
