import { useEffect, useState, type SubmitEvent } from 'react';
import type { Keypair } from '@stellar/stellar-sdk/base';
import type { ProblemKey } from '@kahmo/disguise';
import { ONE, parseAmount, type Stroops } from '../lib/money.ts';
import { USDC } from '../savings/contracts.ts';
import { mostFee } from '../savings/guard.ts';
import { findPerson } from '../state/book.ts';
import { CRATE_RESERVE } from '../stellar/crates.ts';
import { CannotPay } from '../state/wallet.ts';
import { isAbroad, readAbroad } from '../abroad/chains.ts';
import { GOES_ABROAD } from '../abroad/contracts.ts';
import { planAbroad, sendAbroad, TRIP_FEE } from '../abroad/send.ts';
import { placeOf, Trip } from './Trip.tsx';
import { assetId, XLM, type Asset } from '../stellar/network.ts';
import { spendable, type PaymentProblem } from '../stellar/payment.ts';
import {
  AMOUNT_PROBLEMS,
  explain,
  settledProblem,
  useApp,
  usePocket,
  useSavings,
  useTheme,
  useView,
} from './app.ts';
import { amountText, CodeForm, Field, FullAddress, Heading, Say, Who } from './parts.tsx';
import { Journey } from './Journey.tsx';

/** From the main wallet in public, or one of the three things the pocket does. */
export type Way = 'send' | 'fill' | 'payPrivately' | 'takeOut';

const USUAL_FEE = 1000n;

interface Draft {
  to: string;
  asset: Asset;
  amount: Stroops;
  memo: string;
  fee: Stroops;
  /** What the delivery costs. Set when it goes to another chain. */
  shipping?: Stroops;
  /** Set when it goes in a crate, for the receiver to scratch open. */
  crate: { needsRoom: boolean } | null;
  /** What is put aside with it. Null when nothing is. */
  aside?: Stroops | null;
}

type Stage =
  | { at: 'write' }
  | { at: 'read'; draft: Draft }
  | { at: 'going'; draft: Draft }
  | { at: 'end'; draft: Draft; problem: ProblemKey | null };

/** How putting something aside after a payment abroad is going. */
type Aside = 'going' | 'done' | 'missed' | 'waiting' | null;

const FIELD_OF: Partial<Record<PaymentProblem | ProblemKey, 'to' | 'memo'>> = {
  self: 'to',
  receiverMissing: 'to',
  receiverCannotHold: 'to',
  crateNotTaken: 'to',
  receiverFrozen: 'to',
  notRegistered: 'to',
  memoNeeded: 'memo',
  memoTooLong: 'memo',
};

export function Send({
  way,
  onBack,
  onPeople,
}: {
  way: Way;
  onBack: () => void;
  onPeople: () => void;
}) {
  const { wallet, pocket, savings } = useApp();
  const view = useView();
  const pocketView = usePocket();
  const { rule } = useSavings();
  const theme = useTheme();
  const { words, problems } = theme;
  const book = view.book!;
  const holdings = view.account?.holdings ?? [];
  const needsPerson = way === 'send' || way === 'payPrivately';

  const [stage, setStage] = useState<Stage>({ at: 'write' });
  const [to, setTo] = useState('');
  const [picked, setPicked] = useState(assetId(holdings[0]?.asset ?? XLM));
  const [text, setText] = useState('');
  const [memo, setMemo] = useState('');
  const [sealed, setSealed] = useState(false);
  const [saves, setSaves] = useState(true);
  const [errors, setErrors] = useState<{ to?: string; amount?: string; memo?: string }>({});
  const [later, setLater] = useState<Aside>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  const far = way === 'send' && isAbroad(to);
  const asset =
    way === 'send' ? (holdings.find((h) => assetId(h.asset) === picked)?.asset ?? XLM) : XLM;
  const free = view.account ? spendable(view.account, asset, USUAL_FEE) : 0n;
  const kept = way === 'send' && sealed && asset.issuer === null ? CRATE_RESERVE : 0n;
  const main = free > kept ? free - kept : 0n;
  const most =
    way === 'send'
      ? main
      : way === 'fill'
        ? main > pocketView.fee + 2n * ONE
          ? main - pocketView.fee - 2n * ONE
          : 0n
        : pocketView.most;
  const seen = way !== 'payPrivately';
  // Only for someone who asked for it, and only with the goods it works with.
  const maySave =
    way === 'send' && (far || !sealed) && rule !== null && assetId(asset) === assetId(USDC);
  const saving = maySave && saves;

  /** What it costs right now to send this much to another chain, and what is put aside with it. */
  const costsAbroad = async (amount: Stroops) => {
    const shipping = await planAbroad(wallet, to, amount);
    const extra = saving ? await savings.aside(amount, shipping) : 0n;
    const aside = extra > 0n ? extra : null;
    const fee = TRIP_FEE + (aside ? mostFee('saveFor') : 0n);
    if (spendable(view.account!, XLM, 0n) < fee) throw new CannotPay('noFeeMoney');
    return { shipping, aside, fee };
  };

  const review = async (event: SubmitEvent) => {
    event.preventDefault();
    if (busy) return;
    const amount = parseAmount(text);
    const wrong: typeof errors = {};
    if (needsPerson && !to) wrong.to = words.peopleEmpty;
    if (needsPerson && !to && book.people.length > 0) wrong.to = `${words.sendTo}?`;
    if (!amount.ok) wrong.amount = problems[AMOUNT_PROBLEMS[amount.problem]];
    else if (way === 'fill' && (amount.value < ONE || amount.value > 100n * ONE))
      wrong.amount = problems.pocketLimit;
    else if (way !== 'send' && amount.value > most) wrong.amount = problems.notEnough;
    setErrors(wrong);
    setNote(null);
    if (!amount.ok || Object.keys(wrong).length > 0) {
      requestAnimationFrame(() =>
        document.querySelector<HTMLElement>('form [aria-invalid=true]')?.focus(),
      );
      return;
    }
    setBusy(true);
    try {
      if (far) {
        const costs = await costsAbroad(amount.value);
        const draft = { to, asset, amount: amount.value, memo: '', crate: null, ...costs };
        return setStage({ at: 'read', draft });
      }
      let fee = pocketView.fee;
      let crate: Draft['crate'] = null;
      let aside: Draft['aside'] = null;
      if (way === 'send' && sealed) {
        const { plan, problem, needsRoom } = await wallet.planCrate(to, asset, amount.value);
        if (problem) return showProblem(problem);
        fee = plan.fee;
        crate = { needsRoom };
      } else if (way === 'send') {
        const words = saving ? '' : memo.trim();
        const { plan, problem } = await wallet.plan(to, asset, amount.value, words);
        if (saving && problem === 'memoNeeded') {
          // A contract can't pass a memo on, so this one goes out on its own.
          setSaves(false);
          setNote(theme.words.save.noNote);
        }
        if (problem) return showProblem(problem);
        fee = plan.fee;
        const extra = saving ? await savings.aside(amount.value) : 0n;
        if (extra > 0n) {
          aside = extra;
          fee = mostFee('payAndSave');
        }
      }
      if (way === 'payPrivately' && !(await pocket.canReceive(to))) {
        setErrors({ to: words.onlyPublic });
        return;
      }
      const note = crate || saving ? '' : memo.trim();
      setStage({
        at: 'read',
        draft: { to, asset, amount: amount.value, memo: note, fee, crate, aside },
      });
    } catch (error) {
      if (far && error instanceof CannotPay) showProblem(error.problem);
      else setNote(explain(error, theme));
    } finally {
      setBusy(false);
    }
  };

  /** Back to reading, with what went wrong. A price that went up is replaced by the new one. */
  const readAgain = async (draft: Draft, error: unknown) => {
    let next = draft;
    if (error instanceof CannotPay && error.problem === 'abroadPrice')
      try {
        next = { ...draft, ...(await costsAbroad(draft.amount)) };
      } catch (now) {
        if (now instanceof CannotPay) {
          showProblem(now.problem);
          return setStage({ at: 'write' });
        }
      }
    setNote(explain(error, theme));
    setStage({ at: 'read', draft: next });
  };

  const pick = (address: string) => {
    setTo(address);
    // Another chain takes one kind of goods, with no note and nothing else along with it.
    if (isAbroad(address)) setPicked(assetId(GOES_ABROAD));
    if (far || isAbroad(address)) setSealed(isAbroad(address));
  };

  const showProblem = (problem: CannotPay['problem']) =>
    setErrors({ [FIELD_OF[problem] ?? 'amount']: problems[problem] });

  if (stage.at === 'write')
    return (
      <form
        className={`slip ${way}`}
        onSubmit={(event) => void review(event)}
        noValidate
        aria-busy={busy}
      >
        <Heading>{words[way]}</Heading>
        <p className={seen ? 'seen' : 'seen covered'}>{seen ? words.seen : words.unseen}</p>
        {needsPerson && (
          <Field label={words.sendTo} error={errors.to}>
            {({ id, describedBy, invalid }) => (
              <div className="pick">
                <select
                  id={id}
                  value={to}
                  onChange={(event) => pick(event.target.value)}
                  aria-describedby={describedBy}
                  aria-invalid={invalid}
                >
                  <option value="">{book.people.length ? '' : words.peopleEmpty}</option>
                  {book.people
                    .filter(({ address }) => way === 'send' || !isAbroad(address))
                    .sort((a, b) => a.name.localeCompare(b.name))
                    .map((person) => (
                      <option key={person.address} value={person.address}>
                        {person.name}
                      </option>
                    ))}
                </select>
                <button type="button" onClick={onPeople}>
                  {words.addPerson}
                </button>
              </div>
            )}
          </Field>
        )}
        {way === 'send' && !far && holdings.length > 1 && (
          <fieldset className="field goods">
            <legend>{words.sendWhat}</legend>
            {holdings.map((holding) => (
              <label key={assetId(holding.asset)}>
                <input
                  type="radio"
                  name="goods"
                  value={assetId(holding.asset)}
                  checked={assetId(holding.asset) === assetId(asset)}
                  onChange={(event) => setPicked(event.target.value)}
                />
                <span>{amountText(theme, holding.asset, 0n).slice(2)}</span>
              </label>
            ))}
          </fieldset>
        )}
        <Field
          label={words.sendAmount}
          help={`${words.available}: ${amountText(theme, asset, most)}${far ? `. ${words.abroad.extra}` : ''}`}
          error={errors.amount}
        >
          {({ id, describedBy, invalid }) => (
            <input
              id={id}
              className="quantity"
              inputMode="decimal"
              autoComplete="off"
              value={text}
              onChange={(event) => setText(event.target.value)}
              aria-describedby={describedBy}
              aria-invalid={invalid}
            />
          )}
        </Field>
        {way === 'send' && !far && (
          <>
            <label className="tick">
              <input
                type="checkbox"
                checked={sealed}
                aria-describedby="seal-help"
                onChange={(event) => setSealed(event.target.checked)}
              />
              {words.crate.seal}
            </label>
            <p id="seal-help" className="help">
              {words.crate.sealHelp}
            </p>
          </>
        )}
        {maySave && (
          <>
            <label className="tick">
              <input
                type="checkbox"
                checked={saves}
                aria-describedby="save-help"
                onChange={(event) => setSaves(event.target.checked)}
              />
              {words.save.also}
            </label>
            <p id="save-help" className="help">
              {words.save.alsoHelp}
            </p>
          </>
        )}
        {way === 'send' && !sealed && !saving && (
          <Field label={words.sendNote} help={`Optional. ${words.seen}.`} error={errors.memo}>
            {({ id, describedBy, invalid }) => (
              <input
                id={id}
                autoComplete="off"
                value={memo}
                onChange={(event) => setMemo(event.target.value)}
                aria-describedby={describedBy}
                aria-invalid={invalid}
              />
            )}
          </Field>
        )}
        <Say urgent>{note}</Say>
        <div className="buttons">
          <button className="main" type="submit" aria-disabled={busy}>
            {busy ? 'One moment' : words.review}
          </button>
          <button type="button" onClick={onBack}>
            Back
          </button>
        </div>
      </form>
    );

  const { draft } = stage;
  if (stage.at === 'read')
    return (
      <Review
        way={way}
        draft={draft}
        needsPerson={needsPerson}
        onBack={() => setStage({ at: 'write' })}
        onLater={setLater}
        onGo={(run) => {
          setStage({ at: 'going', draft });
          run.then(
            (problem) => setStage({ at: 'end', draft, problem }),
            (error: unknown) => void readAgain(draft, error),
          );
        }}
        note={note}
      />
    );

  const problem = stage.at === 'end' ? stage.problem : null;
  // Abroad, something is only put aside once the payment has left for certain.
  const nothingAside = later === 'missed' || (problem !== null && draft.shipping !== undefined);
  return (
    <section className={`slip ${way} ${stage.at} ${problem ?? 'fine'}`}>
      <Heading>
        {stage.at === 'going'
          ? words.working
          : problem
            ? words[way]
            : draft.shipping !== undefined
              ? words.abroad.left
              : draft.crate
                ? words.crate.sent
                : words.done}
      </Heading>
      <Journey state={stage.at === 'going' ? 'going' : problem ? 'stopped' : 'arrived'} />
      <Summary way={way} draft={nothingAside ? { ...draft, aside: null } : draft} />
      <Say>
        {stage.at === 'going'
          ? pocketView.step
            ? words.steps[pocketView.step]
            : words.working
          : problem
            ? problems[problem]
            : ''}
      </Say>
      {stage.at === 'end' && !problem && draft.shipping !== undefined && <Trip />}
      {later && later !== 'done' && (
        <Say>{later === 'missed' ? words.save.missed : words.save.still}</Say>
      )}
      {stage.at === 'end' && later !== 'going' && (
        <div className="buttons">
          <button className="main" type="button" onClick={onBack}>
            Done
          </button>
        </div>
      )}
    </section>
  );
}

function Summary({ way, draft }: { way: Way; draft: Draft }) {
  const theme = useTheme();
  const { words } = theme;
  const abroad = readAbroad(draft.to);
  return (
    <dl className="summary">
      {draft.to && (
        <div>
          <dt>{words.sendTo}</dt>
          <dd>
            <Who address={draft.to} />
          </dd>
        </div>
      )}
      {abroad && (
        <div>
          <dt>{words.abroad.where}</dt>
          <dd>{placeOf(theme, abroad.chain)}</dd>
        </div>
      )}
      <div>
        <dt>{words.sendWhat}</dt>
        <dd className="count">{amountText(theme, draft.asset, draft.amount)}</dd>
      </div>
      {typeof draft.aside === 'bigint' && (
        <div>
          <dt>{words.save.aside}</dt>
          <dd>{amountText(theme, draft.asset, draft.aside)}</dd>
        </div>
      )}
      <div>
        <dt>{words.fee}</dt>
        <dd>
          {way === 'send' ? 'up to ' : 'about '}
          {amountText(theme, XLM, way === 'send' ? draft.fee : draft.fee + ONE / 2n)}
        </dd>
      </div>
      {draft.shipping !== undefined && (
        <div>
          <dt>{words.abroad.shipping}</dt>
          <dd>{amountText(theme, draft.asset, draft.shipping)}</dd>
        </div>
      )}
      {draft.crate && (
        <div>
          <dt>{words.crate.seal}</dt>
          <dd>{amountText(theme, XLM, CRATE_RESERVE)}</dd>
        </div>
      )}
      {draft.memo && (
        <div>
          <dt>{words.sendNote}</dt>
          <dd>{theme.id === 'real' ? draft.memo : `${[...draft.memo].length} letters`}</dd>
        </div>
      )}
    </dl>
  );
}

function Review(props: {
  way: Way;
  draft: Draft;
  needsPerson: boolean;
  onBack: () => void;
  onGo: (run: Promise<ProblemKey | null>) => void;
  onLater: (state: Aside) => void;
  note: string | null;
}) {
  const { way, draft, needsPerson, onBack, onGo, onLater, note } = props;
  const { wallet, pocket, savings, askToPeek } = useApp();
  const view = useView();
  const theme = useTheme();
  const { words } = theme;
  const checked = !needsPerson || Boolean(findPerson(view.book!, draft.to)?.checked);
  const isReal = theme.id === 'real';
  const [marked, setMarked] = useState(false);

  // Once the address was checked there is no reason to keep it on show.
  useEffect(() => {
    if (marked) wallet.hide();
  }, [marked, wallet]);

  return (
    <section className={`slip ${way}`}>
      <Heading>{words.review}</Heading>
      <Summary way={way} draft={draft} />
      <p className={way === 'payPrivately' ? 'seen covered' : 'seen'}>
        {way === 'payPrivately' ? words.unseen : words.seen}
      </p>
      {draft.crate?.needsRoom && <p>{words.crate.needsRoom}</p>}
      <Say urgent>{note}</Say>
      {checked ? (
        <CodeForm
          action={words.confirm}
          onAnswer={async (how) => {
            // Checked here first, so a wrong code never leaves this page.
            if ('pin' in how) await wallet.confirm(how);
            const { to, amount, shipping, aside } = draft;
            if (shipping !== undefined)
              return onGo(
                new Promise((left, stopped) => {
                  // The page says it has left before anything is put aside.
                  const save = async (key: Keypair) => {
                    onLater('going');
                    left(null);
                    onLater(await savings.saveFor(key, { amount, aside: aside! }));
                  };
                  const trip = { to, amount, shipping };
                  sendAbroad(wallet, how, trip, undefined, aside ? save : undefined).then(
                    (settled) => left(settledProblem(settled)),
                    stopped,
                  );
                }),
              );
            const run =
              way === 'send'
                ? (draft.crate
                    ? wallet.sendCrate(how, {
                        toAddress: draft.to,
                        asset: draft.asset,
                        amount: draft.amount,
                      })
                    : typeof draft.aside === 'bigint'
                      ? savings.payAndSave(how, {
                          toAddress: draft.to,
                          amount: draft.amount,
                          aside: draft.aside,
                        })
                      : wallet.pay(how, {
                          toAddress: draft.to,
                          asset: draft.asset,
                          amount: draft.amount,
                          memo: draft.memo,
                        })
                  ).then(settledProblem)
                : (way === 'fill'
                    ? pocket.fill(how, draft.amount)
                    : way === 'takeOut'
                      ? pocket.takeOut(how, draft.amount)
                      : pocket.pay(how, draft.to, draft.amount)
                  ).then((state) => (state === 'done' ? null : 'waiting'));
            onGo(run);
          }}
        />
      ) : (
        <div className="first">
          <p>{words.firstTime}</p>
          {isReal ? (
            <>
              <FullAddress address={draft.to} />
              <button
                className="main"
                type="button"
                onClick={() => void wallet.markChecked(draft.to).then(() => setMarked(true))}
              >
                {words.matches}
              </button>
            </>
          ) : (
            <button className="main" type="button" onClick={askToPeek}>
              Look underneath
            </button>
          )}
        </div>
      )}
      <div className="buttons">
        <button type="button" onClick={onBack}>
          Change it
        </button>
      </div>
    </section>
  );
}
