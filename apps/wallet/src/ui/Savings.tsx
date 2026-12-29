import { useEffect, useState, type ReactNode, type SubmitEvent } from 'react';
import type { ProblemKey } from '@kahmo/disguise';
import { ONE, parseAmount, showAmount, type Stroops } from '../lib/money.ts';
import { USDC } from '../savings/contracts.ts';
import { mostFee, type AllowedSaving, type RuleSettings } from '../savings/guard.ts';
import {
  canTake,
  endOfDay,
  farEnough,
  goalNumbers,
  Savings,
  SavingsProblem,
  typedGoalName,
  type Goal,
  type Rule,
} from '../savings/savings.ts';
import type { Book } from '../state/book.ts';
import type { How } from '../state/wallet.ts';
import { XLM } from '../stellar/network.ts';
import type { Settled } from '../stellar/outbox.ts';
import { holdingOf, spendable } from '../stellar/payment.ts';
import {
  AMOUNT_PROBLEMS,
  explain,
  settledProblem,
  useApp,
  useSavings,
  useTheme,
  useView,
  type Look,
} from './app.ts';
import { PutAside } from './Drawing.tsx';
import { amountText, CodeForm, Field, Heading, Say, when } from './parts.tsx';

const DATE = new Intl.DateTimeFormat(undefined, {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});
const dateText = (time: number): string => DATE.format(time);

/** "2027-03-01" for a day where the user is, the way a date field wants it. */
const dayValue = (time: number): string => {
  const date = new Date(time);
  const two = (part: number) => String(part).padStart(2, '0');
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
};

/** The first day a new goal can be for. Usually tomorrow, and the day after late at night. */
const firstDay = (now = Date.now()): string => {
  const tomorrow = dayValue(now + 86_400_000);
  return farEnough(endOfDay(tomorrow), now) ? tomorrow : dayValue(now + 2 * 86_400_000);
};

/** Sentences about these goods, by the name they go by here. */
const fill = (theme: Look, text: string): string => text.replace('{goods}', theme.token(USDC).many);

/** The name the user typed for a goal, or a number that stays the same. */
export function goalName(theme: Look, book: Book, goals: readonly Goal[], id: bigint): string {
  return typedGoalName(book, id) ?? `${theme.words.save.goal} ${goalNumbers(goals).get(id) ?? ''}`;
}

/** Where the money put aside with each payment goes. */
function useRulePlace(): (goalId: bigint | null) => string {
  const { book } = useView();
  const { goals } = useSavings();
  const theme = useTheme();
  return (goalId) =>
    goalId !== null && goals?.some(({ id }) => id === goalId)
      ? goalName(theme, book!, goals, goalId)
      : theme.words.save.pile;
}

/** On the front page: what is put aside, and the way in. */
export function SavingsSign() {
  const { go } = useApp();
  const { account, book } = useView();
  const { goals, rule } = useSavings();
  const theme = useTheme();
  const { save } = theme.words;
  if (!account) return null;
  const pile = rule?.pile ?? 0n;
  return (
    <section className="aside" aria-labelledby="aside">
      <h2 id="aside">{save.title}</h2>
      {goals && (goals.length > 0 || pile > 0n) ? (
        <ul>
          {goals.map((goal) => (
            <li key={String(goal.id)}>
              <PutAside part={partOf(goal)} shut={!canTake(goal)} />
              <span>
                <b>{goalName(theme, book!, goals, goal.id)}</b> <Progress goal={goal} />
              </span>
            </li>
          ))}
          {pile > 0n && (
            <li>
              <span>
                <b>{save.pile}</b> {amountText(theme, USDC, pile)}
              </span>
            </li>
          )}
        </ul>
      ) : (
        <p>{save.about}</p>
      )}
      <button type="button" className="visit" onClick={() => go('savings')}>
        {goals?.length || rule ? save.title : save.start}
      </button>
    </section>
  );
}

const partOf = ({ saved, target }: Goal): number => Number((saved * 1000n) / target) / 1000;

function Progress({ goal }: { goal: Goal }) {
  const theme = useTheme();
  return (
    <span>
      {showAmount(goal.saved)} of {amountText(theme, USDC, goal.target)}
    </span>
  );
}

/** What stopped it, in words that fit something that was being put aside. */
const saidOf = (settled: Settled): ProblemKey | null => {
  const problem = settledProblem(settled);
  return problem === 'refused' ? 'goodsRefused' : problem;
};

interface Told {
  onSending: (sending: boolean) => void;
  onDone: (said: string) => void;
}

/** Shows what is about to happen and asks for the code. Used for every change on this page. */
function Agree(
  props: Told & {
    act: AllowedSaving['act'];
    rows: readonly (readonly [string, ReactNode])[];
    action: string;
    run: (how: How) => Promise<Settled>;
    onBack: () => void;
  },
) {
  const { act, rows, action, run, onBack, onSending, onDone } = props;
  const { wallet } = useApp();
  const theme = useTheme();
  return (
    <div className="agree">
      <dl className="summary">
        {[...rows, [theme.words.fee, `up to ${amountText(theme, XLM, mostFee(act))}`] as const].map(
          ([name, value]) => (
            <div key={name}>
              <dt>{name}</dt>
              <dd>{value}</dd>
            </div>
          ),
        )}
      </dl>
      <p className="seen">{theme.words.seen}</p>
      <CodeForm
        action={action}
        onAnswer={async (how) => {
          // Checked here first, so a wrong code is told at once.
          if ('pin' in how) await wallet.confirm(how);
          onSending(true);
          const settled = await run(how).finally(() => onSending(false));
          const problem = saidOf(settled);
          onBack();
          onDone(problem ? theme.problems[problem] : 'Done.');
        }}
      >
        <button type="button" onClick={onBack}>
          Change it
        </button>
      </CodeForm>
    </div>
  );
}

function AmountField(props: {
  label: string;
  help?: string;
  value: string;
  error: string | undefined;
  onChange: (value: string) => void;
}) {
  return (
    <Field label={props.label} help={props.help} error={props.error}>
      {({ id, describedBy, invalid }) => (
        <input
          id={id}
          className="quantity"
          inputMode="decimal"
          autoComplete="off"
          value={props.value}
          onChange={(event) => props.onChange(event.target.value)}
          aria-describedby={describedBy}
          aria-invalid={invalid}
        />
      )}
    </Field>
  );
}

const focusWrong = () =>
  requestAnimationFrame(() =>
    document.querySelector<HTMLElement>('form [aria-invalid=true]')?.focus(),
  );

export function SavingsPage() {
  const { go, wallet, savings } = useApp();
  const { account, book } = useView();
  const { goals, rule, offline } = useSavings();
  const theme = useTheme();
  const { words, problems } = theme;
  const [said, setSaid] = useState<string | null>(null);
  // While this page itself is sending, the forms stay and say so.
  const [sending, setSending] = useState(false);
  const stuck = book!.outbox !== null && !sending;
  const ready = Boolean(account && holdingOf(account, USDC));

  useEffect(() => {
    if (ready) void savings.refresh().catch(() => undefined);
  }, [ready, savings]);
  useEffect(() => {
    if (stuck) void wallet.resume().catch(() => undefined);
  }, [stuck, wallet]);

  const told: Told = {
    onSending: setSending,
    onDone: (text) => {
      setSaid(text);
      // The form is gone now, so the focus needs somewhere to go.
      document.querySelector('h1')?.focus();
    },
  };
  return (
    <>
      <Heading>{words.save.title}</Heading>
      <p>{words.save.about}</p>
      <Say>{stuck ? problems.waiting : (said ?? (offline && problems.offline))}</Say>
      {!account && <p>{words.notOpen}.</p>}
      {account && !ready && (
        <div className="slip">
          <p>{fill(theme, words.save.needs)}</p>
          <div className="buttons">
            <button type="button" className="main" onClick={() => go('goods', { asset: USDC })}>
              {words.makeRoom}
            </button>
          </div>
        </div>
      )}
      {ready && !goals && !offline && <p>One moment</p>}
      {ready && goals && (
        <>
          {goals.length === 0 ? (
            <p>{words.save.none}</p>
          ) : (
            <ul className="people goals">
              {goals.map((goal) => (
                <GoalRow key={String(goal.id)} goal={goal} goals={goals} stuck={stuck} {...told} />
              ))}
            </ul>
          )}
          {!stuck && <NewGoal {...told} />}
          {!stuck && <RuleSlip key={rule ? 'on' : 'off'} rule={rule} goals={goals} {...told} />}
        </>
      )}
      <div className="buttons">
        <button type="button" onClick={() => go('home')}>
          Back
        </button>
      </div>
    </>
  );
}

function GoalRow(props: { goal: Goal; goals: readonly Goal[]; stuck: boolean } & Told) {
  const { goal, goals, stuck, ...told } = props;
  const { savings } = useApp();
  const { account, book } = useView();
  const theme = useTheme();
  const { words, problems } = theme;
  const { save } = words;
  const [text, setText] = useState('');
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [ask, setAsk] = useState<{ add: Stroops } | { back: Stroops } | null>(null);
  const left = goal.target - goal.saved;
  const late = Date.now() > goal.by;
  const free = canTake(goal);
  const have = spendable(account!, USDC, 0n);
  const most = have < left ? have : left;

  const add = (event: SubmitEvent) => {
    event.preventDefault();
    const amount = parseAmount(text);
    const problem = !amount.ok
      ? AMOUNT_PROBLEMS[amount.problem]
      : amount.value > left
        ? 'savingTooMuch'
        : amount.value > have
          ? 'notEnough'
          : null;
    setError(problem ? problems[problem] : undefined);
    if (problem) focusWrong();
    else if (amount.ok) setAsk({ add: amount.value });
  };
  const take = async () => {
    if (busy) return;
    setBusy(true);
    try {
      setAsk({ back: await savings.wouldGet(goal) });
      setError(undefined);
    } catch (problem) {
      setError(explain(problem, theme));
    } finally {
      setBusy(false);
    }
  };
  const reset = () => {
    setAsk(null);
    setText('');
  };

  return (
    <li>
      <details>
        <summary>
          <PutAside part={partOf(goal)} shut={!free} />
          <span>
            <span className="who">{goalName(theme, book!, goals, goal.id)}</span>{' '}
            <Progress goal={goal} />
          </span>
        </summary>
        <p>
          {left === 0n
            ? save.full
            : late
              ? save.late
              : `${goal.shut ? save.shutUntil : save.readyBy} ${dateText(goal.by)}`}
        </p>
        {stuck ? null : ask && 'add' in ask ? (
          <Agree
            {...told}
            act="addTo"
            rows={[[save.aside, amountText(theme, USDC, ask.add)]]}
            action={save.add}
            run={(how) => savings.addTo(how, goal, ask.add)}
            onBack={reset}
          />
        ) : ask ? (
          <Agree
            {...told}
            act="takeBack"
            rows={[[save.back, amountText(theme, USDC, ask.back)]]}
            action={save.take}
            run={(how) => savings.takeBack(how, goal)}
            onBack={reset}
          />
        ) : (
          <>
            {left > 0n && !late && (
              <form onSubmit={add} noValidate>
                <AmountField
                  label={words.sendAmount}
                  help={`${words.available}: ${amountText(theme, USDC, most)}`}
                  value={text}
                  error={error}
                  onChange={setText}
                />
                <div className="buttons">
                  <button type="submit" className="main">
                    {save.add}
                  </button>
                </div>
              </form>
            )}
            {(left === 0n || late) && <Say urgent>{error}</Say>}
            {free && (
              <div className="buttons">
                <button type="button" aria-disabled={busy} onClick={() => void take()}>
                  {busy ? 'One moment' : save.take}
                </button>
              </div>
            )}
          </>
        )}
      </details>
    </li>
  );
}

function NewGoal(told: Told) {
  const { savings } = useApp();
  const theme = useTheme();
  const { words, problems } = theme;
  const { save } = words;
  const [name, setName] = useState('');
  const [text, setText] = useState('');
  const [day, setDay] = useState('');
  const [shut, setShut] = useState(false);
  const [errors, setErrors] = useState<{ name?: string; amount?: string; day?: string }>({});
  const [wish, setWish] = useState<Parameters<Savings['startGoal']>[1] | null>(null);

  const review = (event: SubmitEvent) => {
    event.preventDefault();
    const wrong: typeof errors = {};
    let tidy: string | null = null;
    try {
      tidy = Savings.tidy(name);
    } catch (error) {
      wrong.name = explain(error, theme);
    }
    const amount = parseAmount(text);
    if (!amount.ok) wrong.amount = problems[AMOUNT_PROBLEMS[amount.problem]];
    const by = endOfDay(day);
    if (!farEnough(by)) wrong.day = problems.savingTooSoon;
    setErrors(wrong);
    if (!amount.ok || Object.keys(wrong).length > 0) return void focusWrong();
    setWish({ name: tidy ?? '', target: amount.value, by, shut });
  };
  const reset = () => setWish(null);

  if (wish)
    return (
      <section className="slip add">
        <h2>{save.start}</h2>
        <Agree
          {...told}
          onDone={(said) => {
            setName('');
            setText('');
            setDay('');
            setShut(false);
            told.onDone(said);
          }}
          act="newGoal"
          rows={[
            ...(wish.name ? [[save.name, wish.name] as const] : []),
            [save.target, amountText(theme, USDC, wish.target)],
            [wish.shut ? save.shutUntil : save.readyBy, dateText(wish.by)],
          ]}
          action={save.start}
          run={(how) => savings.startGoal(how, wish)}
          onBack={reset}
        />
      </section>
    );
  return (
    <form className="slip add" onSubmit={review} noValidate>
      <h2>{save.start}</h2>
      <Field label={save.name} help={save.nameHelp} error={errors.name}>
        {({ id, describedBy, invalid }) => (
          <input
            id={id}
            value={name}
            autoComplete="off"
            onChange={(event) => setName(event.target.value)}
            aria-describedby={describedBy}
            aria-invalid={invalid}
          />
        )}
      </Field>
      <AmountField label={save.target} value={text} error={errors.amount} onChange={setText} />
      <Field label={save.by} error={errors.day}>
        {({ id, describedBy, invalid }) => (
          <input
            id={id}
            type="date"
            min={firstDay()}
            value={day}
            onChange={(event) => setDay(event.target.value)}
            aria-describedby={describedBy}
            aria-invalid={invalid}
          />
        )}
      </Field>
      <label className="tick">
        <input
          type="checkbox"
          checked={shut}
          aria-describedby="shut-help"
          onChange={(event) => setShut(event.target.checked)}
        />
        {save.shut}
      </label>
      <p id="shut-help" className="help">
        {save.shutHelp}
      </p>
      <div className="buttons">
        <button className="main" type="submit">
          {words.review}
        </button>
      </div>
    </form>
  );
}

const DAYS = Array.from({ length: 28 }, (_, i) => i + 1);
const ROUND = [ONE, 5n * ONE, 10n * ONE];

function RuleSlip({ rule, goals, ...told }: { rule: Rule | null; goals: readonly Goal[] } & Told) {
  const { savings } = useApp();
  const theme = useTheme();
  const { words } = theme;
  const { save } = words;
  const place = useRulePlace();
  const [doing, setDoing] = useState<'change' | 'end' | 'take' | null>(null);
  const reset = () => setDoing(null);

  const open = rule && Date.now() >= rule.opens.from && Date.now() < rule.opens.to;
  return (
    <section className="slip add rule">
      <h2>{save.rule}</h2>
      <p>{fill(theme, save.ruleHelp)}</p>
      {rule && doing !== 'change' && (
        <>
          <dl className="summary">
            <RuleRows rule={rule} />
            <div>
              <dt>{save.pile}</dt>
              <dd className="count">{amountText(theme, USDC, rule.pile)}</dd>
            </div>
          </dl>
          <p>
            {open
              ? `${save.openNow} ${when(new Date(rule.opens.to))}.`
              : `${save.opens} ${when(new Date(rule.opens.from))}.`}
          </p>
        </>
      )}
      {(!rule || doing === 'change') && (
        <RuleForm rule={rule} goals={goals} place={place} onBack={rule ? reset : null} {...told} />
      )}
      {rule && doing === 'take' && (
        <Agree
          {...told}
          act="openPile"
          rows={[[save.back, amountText(theme, USDC, rule.pile)]]}
          action={save.takePile}
          run={(how) => savings.openPile(how, rule.pile)}
          onBack={reset}
        />
      )}
      {rule && doing === 'end' && (
        <Agree
          {...told}
          act="endRule"
          rows={[]}
          action={save.endRule}
          run={(how) => savings.endRule(how)}
          onBack={reset}
        />
      )}
      {rule && !doing && (
        <div className="buttons">
          {open && rule.pile > 0n && (
            <button type="button" className="main" onClick={() => setDoing('take')}>
              {save.takePile}
            </button>
          )}
          <button type="button" onClick={() => setDoing('change')}>
            {save.changeRule}
          </button>
          {rule.pile === 0n && (
            <button type="button" className="danger" onClick={() => setDoing('end')}>
              {save.endRule}
            </button>
          )}
        </div>
      )}
    </section>
  );
}

/** The rule in words, one line for each part of it. */
function ruleRows(theme: Look, rule: RuleSettings, place: string) {
  const { save } = theme.words;
  return [
    ...(rule.percentBps === null ? [] : [[save.percent, `${rule.percentBps / 100}`] as const]),
    ...(rule.roundUp === null ? [] : [[save.round, showAmount(rule.roundUp)] as const]),
    [save.into, place] as const,
    [save.day, `${rule.day}`] as const,
  ];
}

function RuleRows({ rule }: { rule: RuleSettings }) {
  const theme = useTheme();
  const place = useRulePlace();
  return ruleRows(theme, rule, place(rule.goalId)).map(([name, value]) => (
    <div key={name}>
      <dt>{name}</dt>
      <dd>{value}</dd>
    </div>
  ));
}

function RuleForm(
  props: {
    rule: Rule | null;
    goals: readonly Goal[];
    place: (goalId: bigint | null) => string;
    onBack: (() => void) | null;
  } & Told,
) {
  const { rule, goals, place, onBack, ...told } = props;
  const { savings } = useApp();
  const theme = useTheme();
  const { words } = theme;
  const { save } = words;
  const [percent, setPercent] = useState(
    rule ? (rule.percentBps === null ? '' : `${rule.percentBps / 100}`) : '10',
  );
  const [roundUp, setRoundUp] = useState<Stroops | null>(rule?.roundUp ?? null);
  // A goal that is over can't take anything, so it is not offered.
  const open = goals.filter(({ by, saved, target }) => by > Date.now() && saved < target);
  const [goalId, setGoalId] = useState(
    open.some(({ id }) => id === rule?.goalId) ? rule!.goalId : null,
  );
  const [day, setDay] = useState(rule?.day ?? 1);
  const [error, setError] = useState<string>();
  const [wish, setWish] = useState<RuleSettings | null>(null);
  const units = [...new Set([...ROUND, ...(rule?.roundUp ? [rule.roundUp] : [])])];

  const review = (event: SubmitEvent) => {
    event.preventDefault();
    const typed = percent.trim();
    const share = /^\d{1,2}$/.test(typed) ? Number(typed) : null;
    const fine = typed === '' ? roundUp !== null : share !== null && share >= 1 && share <= 50;
    setError(fine ? undefined : 'Write a whole number from 1 to 50.');
    if (!fine) return void focusWrong();
    setWish({ percentBps: share === null ? null : share * 100, roundUp, goalId, day });
  };

  if (wish)
    return (
      <Agree
        {...told}
        act={rule ? 'changeRule' : 'startRule'}
        rows={ruleRows(theme, wish, place(wish.goalId))}
        action={rule ? save.changeRule : save.startRule}
        run={async (how) => {
          // What is on screen has to be what the ledger has, or this could start a second rule.
          if (savings.view.offline) throw new SavingsProblem('offline');
          const settled = await savings.setRule(how, wish);
          onBack?.();
          return settled;
        }}
        onBack={() => setWish(null)}
      />
    );
  return (
    <form onSubmit={review} noValidate>
      <Field label={save.percent} error={error}>
        {({ id, describedBy, invalid }) => (
          <input
            id={id}
            className="quantity"
            inputMode="numeric"
            autoComplete="off"
            value={percent}
            onChange={(event) => setPercent(event.target.value)}
            aria-describedby={describedBy}
            aria-invalid={invalid}
          />
        )}
      </Field>
      <fieldset className="field goods">
        <legend>{save.round}</legend>
        {[null, ...units].map((unit) => (
          <label key={String(unit)}>
            <input
              type="radio"
              name="round"
              checked={roundUp === unit}
              onChange={() => setRoundUp(unit)}
            />
            <span>{unit === null ? save.noRound : showAmount(unit)}</span>
          </label>
        ))}
      </fieldset>
      <Field label={save.into}>
        {({ id }) => (
          <select
            id={id}
            value={goalId === null ? '' : String(goalId)}
            onChange={(event) =>
              setGoalId(event.target.value === '' ? null : BigInt(event.target.value))
            }
          >
            <option value="">{save.pile}</option>
            {open.map((goal) => (
              <option key={String(goal.id)} value={String(goal.id)}>
                {place(goal.id)}
              </option>
            ))}
          </select>
        )}
      </Field>
      <Field label={save.day} help={save.dayHelp}>
        {({ id, describedBy }) => (
          <select
            id={id}
            value={day}
            onChange={(event) => setDay(Number(event.target.value))}
            aria-describedby={describedBy}
          >
            {DAYS.map((number) => (
              <option key={number}>{number}</option>
            ))}
          </select>
        )}
      </Field>
      <div className="buttons">
        <button className="main" type="submit">
          {words.review}
        </button>
        {onBack && (
          <button type="button" onClick={onBack}>
            Back
          </button>
        )}
      </div>
    </form>
  );
}
