import { useEffect, useRef, useState } from 'react';
import { findPerson } from '../state/book.ts';
import { canOpen, opensFrom, type Crate } from '../stellar/crates.ts';
import { assetId } from '../stellar/network.ts';
import { holdingOf } from '../stellar/payment.ts';
import { showAmount } from '../lib/money.ts';
import { artOf, settledProblem, useApp, useTheme, useView } from './app.ts';
import { amountText, CodeForm, Heading, Say, Who } from './parts.tsx';
import { Scratch } from './Scratch.tsx';
import { Find } from './sea/art.tsx';
import { Clam } from './sea/clam.tsx';
import { Rack } from './timber/art.tsx';
import { SealedCrate } from './timber/crate.tsx';

const DAY = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'long' });
/** Anyone can send crates, so a flood of them must not bury the page. */
const MOST_SHOWN = 20;

function Parcel() {
  return useView().theme === 'timber' ? <SealedCrate /> : <Clam />;
}

/** Crates other people left. What is inside is never said here. */
export function CratesIn() {
  const { crates, book, readAt } = useView();
  const { words } = useTheme();
  const waiting = crates.filter(
    ({ from, rule }) => from !== book!.mainAddress && canOpen(rule, readAt ?? 0),
  );
  const known = waiting.filter(({ from }) => findPerson(book!, from));
  const strangers = waiting.filter(({ from }) => !findPerson(book!, from));
  if (waiting.length === 0) return null;
  return (
    <section className="crates" aria-labelledby="crates-in">
      <h2 id="crates-in">{words.crate.forYou}</h2>
      {known.length > 0 && <List crates={known} />}
      {strangers.length > 0 && (
        <details>
          <summary>
            {words.crate.strangers} ({strangers.length})
          </summary>
          <p>{words.crate.strangersHelp}</p>
          <List crates={strangers.slice(0, MOST_SHOWN)} />
        </details>
      )}
    </section>
  );
}

function List({ crates }: { crates: readonly Crate[] }) {
  const { go, wallet } = useApp();
  const { words } = useTheme();
  return (
    <ul>
      {crates.map(({ id, from }) => (
        <li key={id}>
          <Parcel />
          <span>
            {words.crate.from} <Who address={from} />
          </span>
          <button type="button" onClick={() => go('crate', { crate: id })}>
            {words.crate.look}
            <span className="sr">
              , {words.crate.from} {wallet.nameOf(from)}
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}

/** The user's own crates that are still closed. */
export function CratesOut() {
  const { go, wallet } = useApp();
  const { crates, book, readAt } = useView();
  const theme = useTheme();
  const { words } = theme;
  const mine = crates.filter(({ from }) => from === book!.mainAddress);
  if (mine.length === 0) return null;
  return (
    <section className="crates" aria-labelledby="crates-out">
      <h2 id="crates-out">{words.crate.unopened}</h2>
      <ul>
        {mine.map(({ id, to, asset, amount, rule }) => {
          const from = opensFrom(rule);
          return (
            <li key={id}>
              <Parcel />
              <span>
                {to && (
                  <>
                    {words.crate.to} <Who address={to} />:{' '}
                  </>
                )}
                {amountText(theme, asset, amount)}
                {from !== null && !canOpen(rule, readAt ?? 0) && (
                  <small>
                    {words.crate.backFrom} {DAY.format(new Date(from))}.
                  </small>
                )}
              </span>
              {canOpen(rule, readAt ?? 0) && (
                <button type="button" onClick={() => go('crate', { crate: id })}>
                  {words.crate.takeBack}
                  {to && <span className="sr">, {wallet.nameOf(to)}</span>}
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** One crate on its own page. */
export function CratePage() {
  const { about, go } = useApp();
  const { crates, readAt } = useView();
  const { problems, words } = useTheme();
  const found = crates.find(({ id }) => id === about.crate);
  // Once opened it leaves the ledger, but the page still has to say how it went.
  const [crate, setCrate] = useState(found);
  if (!crate && found) setCrate(found);
  if (crate) return <Opening crate={crate} />;
  return (
    <>
      <Heading>{words.crate.forYou}</Heading>
      <p>{readAt ? problems.crateGone : 'One moment'}</p>
      <div className="buttons">
        <button type="button" onClick={() => go('home')}>
          Back
        </button>
      </div>
    </>
  );
}

function Opening({ crate }: { crate: Crate }) {
  const { wallet, go } = useApp();
  const { book, account, theme: scene } = useView();
  const theme = useTheme();
  const { words, problems } = theme;
  const mine = crate.from === book!.mainAddress;
  const other = mine ? crate.to : crate.from;
  const stranger = !mine && !findPerson(book!, crate.from);
  const [open, setOpen] = useState(mine);
  const [said, setSaid] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const result = useRef<HTMLDivElement>(null);
  const room = crate.asset.issuer === null || (account && holdingOf(account, crate.asset));
  const what = amountText(theme, crate.asset, crate.amount);
  const number = showAmount(crate.amount);
  const art = artOf(book!, crate.asset);

  useEffect(() => void wallet.dressCrate(crate).catch(() => undefined), [wallet, crate]);

  return (
    <section className="slip opening">
      <Heading>
        {mine ? words.crate.to : words.crate.from} {other && <Who address={other} />}
      </Heading>
      {stranger && <p>{words.crate.strangersHelp}</p>}
      <Scratch id={crate.id} covered={!open} onReveal={() => setOpen(true)}>
        {scene === 'timber' ? <Rack goods={art} amount={crate.amount} /> : <Find goods={art} />}
        <p>
          <b>{number}</b> <span>{what.slice(number.length + 1)}</span>
        </p>
      </Scratch>
      <div ref={result} tabIndex={-1} className={said ? 'result' : 'result sr'}>
        <Say>{said ?? (open ? `${words.crate.inside}: ${what}` : '')}</Say>
      </div>
      {!open && (
        <>
          <p>{words.crate.scratch}</p>
          <div className="buttons">
            <button
              type="button"
              onClick={() => {
                setOpen(true);
                // The button is gone now, so the focus needs somewhere to go.
                result.current?.focus();
              }}
            >
              {words.crate.open}
            </button>
          </div>
        </>
      )}
      {open && !done && !room && (
        <>
          <p>{words.crate.makeRoom}</p>
          <div className="buttons">
            <button
              className="main"
              type="button"
              onClick={() => go('goods', { crate: crate.id, asset: crate.asset })}
            >
              {words.makeRoom}
            </button>
          </div>
        </>
      )}
      {open && !done && room && (
        <CodeForm
          key={assetId(crate.asset)}
          action={mine ? words.crate.takeBack : words.crate.keep}
          onAnswer={async (how) => {
            const problem = settledProblem(await wallet.openCrate(how, crate));
            setDone(true);
            setSaid(
              problem
                ? problems[problem === 'refused' ? 'crateRefused' : problem]
                : `${mine ? words.crate.takenBack : words.crate.kept}: ${what}`,
            );
            result.current?.focus();
          }}
        />
      )}
      <div className="buttons">
        <button type="button" onClick={() => go('home')}>
          Back
        </button>
      </div>
    </section>
  );
}
