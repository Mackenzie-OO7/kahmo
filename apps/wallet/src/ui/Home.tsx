import { useEffect, useRef, useState } from 'react';
import type { HistoryEntry } from '../stellar/horizon.ts';
import { findPerson } from '../state/book.ts';
import { parseAddress } from '../stellar/address.ts';
import { isStuck, tripOf } from '../abroad/send.ts';
import { assetId, imitates, knownFor, NETWORK, type Asset } from '../stellar/network.ts';
import { artOf, explain, useApp, useSkin, useTheme, useView } from './app.ts';
import { Drawing } from './Drawing.tsx';
import { HowToFinish, useTrips } from './Trip.tsx';
import { amountText, Heading, Say, useHold, when, When, Who } from './parts.tsx';
import { CratesIn, CratesOut } from './Crates.tsx';
import { Mark } from './Mark.tsx';
import { Pet } from './Pet.tsx';
import { SavingsSign } from './Savings.tsx';
import { DepthLines, Find } from './sea/art.tsx';
import { Rack } from './timber/art.tsx';
import { showAmount } from '../lib/money.ts';

export function Home() {
  const { wallet, go } = useApp();
  const view = useView();
  const skin = useSkin();
  const theme = useTheme();
  const { words, problems } = theme;
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const waiting = view.book!.outbox !== null;
  const pet = Boolean(view.account) && view.book!.pet !== false;

  useEffect(() => {
    if (waiting) void wallet.resume().catch(() => undefined);
  }, [waiting, wallet]);

  const fund = async () => {
    setBusy(true);
    setNote(null);
    try {
      await wallet.fund();
    } catch (error) {
      setNote(explain(error, theme));
    } finally {
      setBusy(false);
    }
  };

  const signs = (
    <div className="signs">
      <button
        type="button"
        className="main"
        onClick={() => go('send')}
        disabled={!view.account || waiting}
      >
        {words.send}
      </button>
      <button type="button" onClick={() => go('receive')}>
        {words.receive}
      </button>
    </div>
  );

  const notices = (
    <>
      {/* The pet says it instead when there is one. */}
      <Say>{waiting && !pet ? problems.waiting : view.offline && problems.offline}</Say>
      <Say urgent>{note}</Say>
    </>
  );

  const start = view.account === null && (
    <div className="slip start">
      <h2>{words.notOpen}</h2>
      <p>{words.notOpenHelp}</p>
      <button
        type="button"
        className="main"
        aria-disabled={busy}
        onClick={() => !busy && void fund()}
      >
        {busy ? 'One moment' : words.starter}
      </button>
    </div>
  );

  const stock = view.account && (
    <section className="stock" aria-labelledby="stock">
      <h2 id="stock">{words.stock}</h2>
      {skin ? <Shelves /> : view.theme === 'timber' ? <Shed /> : <SeaBed />}
      <button type="button" className="manage" onClick={() => go('goods')}>
        {words.manage}
      </button>
    </section>
  );

  return (
    <div className="home">
      <Heading>{words.title}</Heading>
      {notices}
      {view.account === undefined && !view.offline && <p>One moment</p>}
      {pet && <Pet />}
      <CratesIn />
      {start}
      {stock}
      {view.account && signs}
      <CratesOut />
      <SavingsSign />
      <History />
      <div className="buttons quiet">
        <button type="button" onClick={() => void wallet.refresh()}>
          {words.refresh}
        </button>
        {view.readAt && <small>Last checked {when(new Date(view.readAt))}</small>}
      </div>
    </div>
  );
}

/** The open-fronted shed: one bay for each kind of goods, with a tally card on its beam. */
function Shed() {
  const { account, book } = useView();
  const theme = useTheme();
  const hold = useHold();
  return (
    <ul className="shed">
      {account!.holdings.map(({ asset, balance }) => (
        <li key={assetId(asset)} {...hold}>
          <Rack goods={artOf(book!, asset)} amount={balance} />
          <p className="tally">
            <Count asset={asset} amount={balance} />
          </p>
          {theme.id === 'real' && !knownFor(asset) && <Unverified asset={asset} />}
        </li>
      ))}
    </ul>
  );
}

/** The goods of a theme somebody made. How they are set out is up to the theme. */
function Shelves() {
  const { account, book } = useView();
  const theme = useTheme();
  const hold = useHold();
  return (
    <ul className="shelves">
      {account!.holdings.map(({ asset, balance }) => (
        <li key={assetId(asset)} {...hold}>
          <Drawing goods={artOf(book!, asset)} />
          <p className="ticket">
            <Count asset={asset} amount={balance} />
          </p>
          {theme.id === 'real' && !knownFor(asset) && <Unverified asset={asset} />}
        </li>
      ))}
    </ul>
  );
}

/** Finds lying on the sea floor, each written beside its drawing like a chart note. */
function SeaBed() {
  const { account, book } = useView();
  const theme = useTheme();
  const hold = useHold();
  return (
    <div className="seabed">
      <DepthLines />
      <ul>
        {account!.holdings.map(({ asset, balance }) => (
          <li key={assetId(asset)} {...hold}>
            <Find goods={artOf(book!, asset)} />
            <p className="sounding">
              <Count asset={asset} amount={balance} />
            </p>
            {theme.id === 'real' && !knownFor(asset) && <Unverified asset={asset} />}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Always the exact amount. What comes after the point is only written smaller. */
function Count({ asset, amount }: { asset: Asset; amount: bigint }) {
  const theme = useTheme();
  const number = showAmount(amount);
  const unit = amountText(theme, asset, amount).slice(number.length + 1);
  const [whole, part] = number.split('.');
  return (
    <>
      <b>
        {whole}
        {part && <small>.{part}</small>}
      </b>{' '}
      <span>{unit}</span>
    </>
  );
}

function Unverified({ asset }: { asset: Asset }) {
  const like = imitates(asset);
  return (
    <small>
      {like
        ? `This is not the ${like.name} this app knows. Another issuer made it.`
        : 'This app does not know the issuer. Be careful with it.'}
    </small>
  );
}

function History() {
  const { wallet } = useApp();
  const { history, account, book } = useView();
  const theme = useTheme();
  const { words } = theme;
  const heading = useRef<HTMLHeadingElement>(null);
  const [said, setSaid] = useState<string | null>(null);
  useTrips();
  if (!account) return null;
  // Offered once for each person, on their newest line. The faucet and the user are not people.
  const offered = new Set<string | null>([
    null,
    NETWORK.faucetAddress,
    book!.mainAddress,
    book!.pocketAddress,
  ]);
  const newest = new Set<string>();
  for (const { id, other } of history)
    // Contracts can send money too, but nobody can pay one from here.
    if (!offered.has(other) && parseAddress(other!).ok && !findPerson(book!, other!)) {
      offered.add(other);
      newest.add(id);
    }
  const keep = (address: string) => {
    wallet.savePerson(address).then(
      () => {
        setSaid(`${wallet.nameOf(address)} is written down.`);
        // The button is gone now, so the focus needs somewhere to go.
        heading.current?.focus();
      },
      (error: unknown) => setSaid(explain(error, theme)),
    );
  };
  return (
    <section className="history" aria-labelledby="history">
      <h2 id="history" ref={heading} tabIndex={-1}>
        {words.history}
      </h2>
      <Say>{said}</Say>
      {history.length === 0 ? (
        <p>{words.historyEmpty}</p>
      ) : (
        <ol className="log">
          {history.map((entry) => (
            <HistoryLine
              key={entry.id}
              entry={entry}
              onKeep={newest.has(entry.id) ? keep : undefined}
            />
          ))}
        </ol>
      )}
    </section>
  );
}

function HistoryLine(props: {
  entry: HistoryEntry;
  onKeep: ((address: string) => void) | undefined;
}) {
  const { onKeep } = props;
  const trip = tripOf(useView().book!, props.entry.hash);
  const entry = trip ? { ...props.entry, other: trip.to } : props.entry;
  const { wallet } = useApp();
  const theme = useTheme();
  const out = ['sent', 'putAside', 'filled', 'crateSent'].includes(entry.kind);
  return (
    <li className={out ? 'out' : 'in'}>
      <When time={entry.time} />
      <span>
        {entry.abroad && !trip
          ? theme.words.abroad.left
          : theme.actions[entry.abroad ? 'sentAbroad' : entry.kind]}{' '}
        {entry.other && <Who address={entry.other} />}
        {trip && !trip.there && (
          <small className="memo">
            {' '}
            {isStuck(trip) ? theme.words.abroad.stuck : theme.words.abroad.left}
          </small>
        )}
        {trip && isStuck(trip) && <HowToFinish trip={trip} as="small" />}
        {/* A memo is written by someone else and could say anything, so it stays underneath. */}
        {theme.id === 'real' && entry.memo && <small className="memo"> Memo: {entry.memo}</small>}
        {entry.aside !== undefined && entry.asset && (
          <small className="memo">
            {' '}
            {theme.words.save.aside}: {amountText(theme, entry.asset, entry.aside)}
          </small>
        )}
        {onKeep && (
          <button type="button" className="keep" onClick={() => onKeep(entry.other!)}>
            {theme.words.keepPerson}
            <span className="sr"> {wallet.nameOf(entry.other!)}</span>
          </button>
        )}
      </span>
      {entry.other && <Mark address={entry.other} />}
      {entry.asset && entry.amount !== null && (
        <b>
          <span className="sr">{out ? 'out ' : 'in '}</span>
          <span aria-hidden="true">{out ? '−' : '+'}</span>
          {amountText(theme, entry.asset, entry.amount)}
        </b>
      )}
    </li>
  );
}
