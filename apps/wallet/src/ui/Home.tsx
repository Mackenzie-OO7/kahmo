import { useEffect, useState } from 'react';
import type { HistoryEntry } from '../stellar/horizon.ts';
import { assetId, imitates, knownFor, type Asset } from '../stellar/network.ts';
import { artOf, explain, useApp, useTheme, useView } from './app.ts';
import { amountText, Heading, Say, useHold, when, When, Who } from './parts.tsx';
import { Mark } from './Mark.tsx';
import { DepthLines, Find } from './sea/art.tsx';
import { Rack } from './timber/art.tsx';
import { showAmount } from '../lib/money.ts';

export function Home() {
  const { wallet, go } = useApp();
  const view = useView();
  const theme = useTheme();
  const { words, problems } = theme;
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const waiting = view.book!.outbox !== null;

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
      <Say>{waiting ? problems.waiting : view.offline && problems.offline}</Say>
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
      {view.theme === 'timber' ? <Shed /> : <SeaBed />}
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
      {start}
      {stock}
      {view.account && signs}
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
  const { history, account } = useView();
  const { words } = useTheme();
  if (!account) return null;
  return (
    <section className="history" aria-labelledby="history">
      <h2 id="history">{words.history}</h2>
      {history.length === 0 ? (
        <p>{words.historyEmpty}</p>
      ) : (
        <ol className="log">
          {history.map((entry) => (
            <HistoryLine key={entry.id} entry={entry} />
          ))}
        </ol>
      )}
    </section>
  );
}

function HistoryLine({ entry }: { entry: HistoryEntry }) {
  const theme = useTheme();
  const out = entry.kind === 'sent' || entry.kind === 'filled';
  return (
    <li className={out ? 'out' : 'in'}>
      <When time={entry.time} />
      <span>
        {theme.actions[entry.kind]} {entry.other && <Who address={entry.other} />}
        {/* A memo is written by someone else and could say anything, so it stays underneath. */}
        {theme.id === 'real' && entry.memo && <small className="memo"> Memo: {entry.memo}</small>}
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
