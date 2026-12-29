import { useEffect, useId, useRef, useState, type ReactNode, type SubmitEvent } from 'react';
import { readAbroad } from '../abroad/chains.ts';
import { showAmount, type Stroops } from '../lib/money.ts';
import type { How } from '../state/wallet.ts';
import type { Asset } from '../stellar/network.ts';
import { explain, useApp, useTheme, useView, type Look } from './app.ts';

/** "20 logs", or "20 USDC" while someone looks underneath. */
export function amountText(theme: Look, asset: Asset, amount: Stroops): string {
  const goods = theme.token(asset);
  return `${showAmount(amount)} ${amount === 10_000_000n ? goods.one : goods.many}`;
}

export function shortAddress(id: string): string {
  const abroad = readAbroad(id);
  const address = abroad?.address ?? id;
  const short = `${address.slice(0, 6)}…${address.slice(-6)}`;
  return abroad ? `${short} on ${abroad.chain.name}` : short;
}

/** The codename, with the real address after it while someone looks underneath. */
export function Who({ address }: { address: string }) {
  const { wallet } = useApp();
  const theme = useTheme();
  useView();
  return (
    <span className="who">
      {wallet.nameOf(address)}
      {theme.id === 'real' && <small> {shortAddress(address)}</small>}
    </span>
  );
}

/** A full address in groups of four, so it can be compared by eye or read aloud. */
export function FullAddress({ address: id }: { address: string }) {
  const abroad = readAbroad(id);
  const address = abroad?.address ?? id;
  return (
    <p className="address" translate="no">
      {abroad && <b>{abroad.chain.name}: </b>}
      {address.match(/.{1,4}/g)?.map((part, index) => (
        <span key={index}>{part} </span>
      ))}
    </p>
  );
}

export function Field(props: {
  label: string;
  help?: string | undefined;
  error?: string | null | undefined;
  children: (ids: { id: string; describedBy: string | undefined; invalid: boolean }) => ReactNode;
}) {
  const id = useId();
  const { label, help, error, children } = props;
  const about = [help && `${id}-help`, error && `${id}-error`].filter(Boolean).join(' ');
  return (
    <div className={error ? 'field wrong' : 'field'}>
      <label htmlFor={id}>{label}</label>
      {children({ id, describedBy: about || undefined, invalid: Boolean(error) })}
      {help && (
        <p className="help" id={`${id}-help`}>
          {help}
        </p>
      )}
      {error && (
        <p className="error" id={`${id}-error`}>
          {error}
        </p>
      )}
    </div>
  );
}

/** Text that a screen reader says when it changes. */
export function Say({ children, urgent = false }: { children?: ReactNode; urgent?: boolean }) {
  return (
    <div role={urgent ? 'alert' : 'status'} className={children ? 'say' : 'say empty'}>
      {children}
    </div>
  );
}

/**
 * Asks for the code, or a fingerprint. Pasting and password managers work, as WCAG 3.3.8 asks.
 * `onAnswer` does the work and throws if the answer was wrong.
 */
export function CodeForm(props: {
  action: string;
  onAnswer: (how: How) => Promise<void>;
  /** More buttons for the same row. */
  children?: ReactNode;
}) {
  const theme = useTheme();
  const { hasPasskey } = useView();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => void (alive.current = false);
  }, []);

  const answer = async (how: How) => {
    setBusy(true);
    setError(null);
    try {
      await props.onAnswer(how);
      if (alive.current) setCode('');
    } catch (problem) {
      if (!alive.current) return;
      setError(explain(problem, theme));
      setCode('');
      input.current?.focus();
    } finally {
      if (alive.current) setBusy(false);
    }
  };
  const submit = (event: SubmitEvent) => {
    event.preventDefault();
    if (!busy) void answer({ pin: code });
  };

  return (
    <form className="code" onSubmit={submit} aria-busy={busy}>
      <Field label={theme.words.code} error={error}>
        {({ id, describedBy, invalid }) => (
          <input
            ref={input}
            id={id}
            type="password"
            autoComplete="current-password"
            autoCapitalize="off"
            spellCheck={false}
            required
            value={code}
            onChange={(event) => setCode(event.target.value)}
            aria-describedby={describedBy}
            aria-invalid={invalid}
          />
        )}
      </Field>
      <div className="buttons">
        <button className="main" type="submit" aria-disabled={busy}>
          {busy ? 'One moment' : props.action}
        </button>
        {hasPasskey && (
          <button
            type="button"
            aria-disabled={busy}
            onClick={() => !busy && void answer({ passkey: true })}
          >
            Use fingerprint or face
          </button>
        )}
        {props.children}
      </div>
      <Say urgent>{error}</Say>
    </form>
  );
}

const HOLD = 500;

/**
 * Press and hold to look underneath. This is only a shortcut: the same thing is always one
 * plain button away in the header, for keyboards, switches and shaky hands.
 */
export function useHold(): {
  onPointerDown: () => void;
  onPointerUp: () => void;
  onPointerLeave: () => void;
  onPointerCancel: () => void;
  onContextMenu: (event: { preventDefault(): void }) => void;
} {
  const { askToPeek } = useApp();
  const since = useRef(0);
  const stop = () => void (since.current = 0);
  return {
    onPointerDown: () => void (since.current = performance.now()),
    // Asked on release, because browsers only show a fingerprint prompt after a finished touch.
    onPointerUp: () => {
      const held = since.current > 0 && performance.now() - since.current >= HOLD;
      stop();
      if (held) askToPeek();
    },
    onPointerLeave: stop,
    onPointerCancel: stop,
    onContextMenu: (event) => {
      if (since.current) event.preventDefault();
    },
  };
}

/** The page heading. Takes the focus when a page opens, so a screen reader starts there. */
export function Heading({ children }: { children: ReactNode }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus({ preventScroll: true }), []);
  return (
    <h1 ref={heading} tabIndex={-1}>
      {children}
    </h1>
  );
}

const DAY = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short' });
const YEAR = new Intl.DateTimeFormat(undefined, { year: 'numeric' });
const CLOCK = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });

export const when = (date: Date): string => `${DAY.format(date)}, ${CLOCK.format(date)}`;

/** The day, with the time under it. Older than this year shows the year instead. */
export function When({ time }: { time: string }) {
  const date = new Date(time);
  if (Number.isNaN(date.getTime())) return null;
  const old = date.getFullYear() !== new Date().getFullYear();
  return (
    <time dateTime={time}>
      {DAY.format(date)} <span>{(old ? YEAR : CLOCK).format(date)}</span>
    </time>
  );
}
