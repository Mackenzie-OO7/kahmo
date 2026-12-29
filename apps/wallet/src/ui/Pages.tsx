import { useEffect, useRef, useState, type SubmitEvent } from 'react';
import { encode } from 'uqr';
import { sameName, tidyName } from '@kahmo/disguise';
import { abroadId, CHAINS, looksForeign, parseForeign, readAbroad } from '../abroad/chains.ts';
import { pinProblem } from '../keys/pin.ts';
import { passkeyPossible } from '../keys/passkey.ts';
import { dropPerson, findPerson, type Person } from '../state/book.ts';
import { BadNotes, LARGEST_FILE } from '../state/notes.ts';
import type { How } from '../state/wallet.ts';
import { clearPocketStorage } from '../pocket/pocket.ts';
import { parseAddress } from '../stellar/address.ts';
import { XLM } from '../stellar/network.ts';
import { practiceAddress } from '../stellar/practice.ts';
import { explain, useApp, usePocket, useTheme, useView, wordsOf } from './app.ts';
import {
  amountText,
  CodeForm,
  Field,
  FullAddress,
  Heading,
  Say,
  useHold,
  When,
  Who,
} from './parts.tsx';
import { saveNames } from './saveNames.ts';
import { Mark } from './Mark.tsx';
import { Send, type Way } from './Send.tsx';
import { MyThemes } from './Themes.tsx';
import { placeOf } from './Trip.tsx';

const PIN_HELP = 'At least 6 characters. A longer phrase is much harder to guess.';
const PIN_WORDS = {
  short: 'Use at least 6 characters.',
  repeated: 'The same character over and over is too easy to guess.',
  sequence: 'Characters in a row are too easy to guess.',
  common: 'That is one of the first ones people try.',
} as const;

/** Someone to try a private payment on, for as long as they are not saved yet. */
function Practice({ onAdded }: { onAdded: (address: string) => void }) {
  const { wallet } = useApp();
  const { book } = useView();
  const { words } = useTheme();
  const [address, setAddress] = useState<string | null>(null);
  useEffect(() => void practiceAddress().then(setAddress), []);
  const own = address === book!.mainAddress || address === book!.pocketAddress;
  if (!address || own || findPerson(book!, address)) return null;
  const add = () =>
    wallet
      .savePerson(address, 'Practice Pal')
      .catch(() => wallet.savePerson(address))
      .then(() => onAdded(address));
  return (
    <section className="practice">
      <p>{words.practiceHelp}</p>
      <div className="buttons">
        <button type="button" onClick={() => void add()}>
          {words.practice}
        </button>
      </div>
    </section>
  );
}

export function People({ onAdded }: { onAdded?: (() => void) | undefined }) {
  const { wallet } = useApp();
  const theme = useTheme();
  const { words, problems } = theme;
  const { book } = useView();
  const [address, setAddress] = useState('');
  const [name, setName] = useState('');
  const [domain, setDomain] = useState('');
  const [errors, setErrors] = useState<{ address?: string; place?: string; name?: string }>({});
  const [said, setSaid] = useState<string | null>(null);

  const add = async (event: SubmitEvent) => {
    event.preventDefault();
    // Tried for anything that is not a Stellar address, so a private key pasted here is caught too.
    const foreign = parseForeign(address);
    const chain = CHAINS.find((one) => String(one.domain) === domain);
    const parsed = foreign.ok
      ? { ok: true as const, address: chain ? abroadId({ chain, ...foreign }) : '' }
      : foreign.problem === 'secret'
        ? foreign
        : parseAddress(address);
    if (!parsed.ok) {
      const problem = {
        empty: problems.addressInvalid,
        invalid: problems.addressInvalid,
        secret: problems.addressSecret,
        contract: problems.addressContract,
        shared: problems.addressShared,
      }[parsed.problem];
      if (parsed.problem === 'secret') setAddress('');
      return setErrors({ address: problem });
    }
    if (!parsed.address) return setErrors({ place: words.abroad.choose });
    if (parsed.address === book!.mainAddress || parsed.address === book!.pocketAddress)
      return setErrors({ address: problems.self });
    const typed = name.trim() ? tidyName(name) : undefined;
    if (typed === null) return setErrors({ name: problems.nameBad });
    if (typed && book!.people.some((p) => p.address !== parsed.address && sameName(p.name, typed)))
      return setErrors({ name: problems.nameTaken });
    await wallet.savePerson(parsed.address, typed);
    setErrors({});
    setAddress('');
    setDomain('');
    setName('');
    setSaid(wallet.nameOf(parsed.address));
    onAdded?.();
  };

  const people = [...book!.people].sort((a, b) => a.name.localeCompare(b.name));
  return (
    <>
      <Heading>{words.people}</Heading>
      {people.length === 0 ? (
        <p>{words.peopleEmpty}</p>
      ) : (
        <ul className="people">
          {people.map((person) => (
            <PersonRow key={person.address} person={person} />
          ))}
        </ul>
      )}
      <Practice
        onAdded={(practice) => {
          setSaid(wallet.nameOf(practice));
          // The button is gone now, so the focus needs somewhere to go.
          document.querySelector('h1')?.focus();
        }}
      />
      <form className="slip add" onSubmit={(event) => void add(event)} noValidate>
        <h2>{words.addPerson}</h2>
        <Field label={words.personAddress} error={errors.address}>
          {({ id, describedBy, invalid }) => (
            <input
              id={id}
              className="hidden-text"
              value={address}
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              onChange={(event) => setAddress(event.target.value)}
              aria-describedby={describedBy}
              aria-invalid={invalid}
            />
          )}
        </Field>
        {looksForeign(address) && (
          <Field label={words.abroad.where} help={words.abroad.whereHelp} error={errors.place}>
            {({ id, describedBy, invalid }) => (
              <select
                id={id}
                value={domain}
                onChange={(event) => setDomain(event.target.value)}
                aria-describedby={describedBy}
                aria-invalid={invalid}
              >
                <option value="" />
                {CHAINS.map((chain) => (
                  <option key={chain.domain} value={chain.domain}>
                    {placeOf(theme, chain)}
                  </option>
                ))}
              </select>
            )}
          </Field>
        )}
        <Field label={words.personName} help={words.personNameHelp} error={errors.name}>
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
        <div className="buttons">
          <button className="main" type="submit">
            Save
          </button>
        </div>
        <Say>{said && `${said} is written down.`}</Say>
      </form>
    </>
  );
}

function PersonRow({ person }: { person: Person }) {
  const { wallet } = useApp();
  const theme = useTheme();
  const { problems } = theme;
  const abroad = readAbroad(person.address);
  const [name, setName] = useState(person.name);
  const [error, setError] = useState<string | null>(null);
  const [sure, setSure] = useState(false);
  const rename = (event: SubmitEvent) => {
    event.preventDefault();
    const tidy = tidyName(name);
    if (!tidy) return setError(problems.nameBad);
    wallet.savePerson(person.address, tidy).then(
      () => setError(null),
      () => setError(problems.nameTaken),
    );
  };
  return (
    <li>
      <details>
        <summary>
          <Mark address={person.address} />
          <Who address={person.address} />
          {abroad && theme.id !== 'real' && <small> {abroad.chain.place}</small>}
        </summary>
        {theme.id === 'real' && <FullAddress address={person.address} />}
        <form onSubmit={rename} noValidate>
          <Field label={theme.words.personName} error={error}>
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
          <div className="buttons">
            <button type="submit">Save the name</button>
            <button
              type="button"
              className="danger"
              onClick={() => {
                if (sure) void wallet.update((book) => dropPerson(book, person.address));
                else setSure(true);
              }}
            >
              {sure ? `Yes, remove ${person.name}` : 'Remove'}
            </button>
          </div>
        </form>
      </details>
    </li>
  );
}

function Code({ text, label }: { text: string; label: string }) {
  const { data, size } = encode(text, { ecc: 'M', border: 3 });
  const path = data
    .flatMap((row, y) => row.map((on, x) => (on ? `M${x} ${y}h1v1h-1z` : '')))
    .join('');
  return (
    <svg className="qr" viewBox={`0 0 ${size} ${size}`} role="img" aria-label={label}>
      <path fill="#fff" d={`M0 0h${size}v${size}H0z`} />
      <path fill="#111" d={path} />
    </svg>
  );
}

export function Receive() {
  const { askToPeek } = useApp();
  const { book } = useView();
  const theme = useTheme();
  const { words } = theme;
  const [copied, setCopied] = useState('');
  if (theme.id !== 'real')
    return (
      <>
        <Heading>{words.receive}</Heading>
        <p>{words.receiveHelp}</p>
        <div className="buttons">
          <button className="main" type="button" onClick={askToPeek}>
            Look underneath
          </button>
        </div>
      </>
    );
  const ways = [
    { title: 'Normal payments', address: book!.mainAddress, about: words.seen },
    ...(book!.pocketReady
      ? [
          {
            title: words.receivePrivately,
            address: book!.pocketAddress,
            about:
              'Give this to people who pay from their own private pocket. The amount stays hidden.',
          },
        ]
      : []),
  ];
  return (
    <>
      <Heading>{words.receive}</Heading>
      {ways.map(({ title, address, about }) => (
        <section className="slip receive" key={address}>
          <h2>{title}</h2>
          <p>{about}</p>
          <Code text={address} label={`QR code of the address for ${title.toLowerCase()}`} />
          <FullAddress address={address} />
          <div className="buttons">
            <button
              type="button"
              onClick={() =>
                void navigator.clipboard.writeText(address).then(() => setCopied(address))
              }
            >
              Copy the address
            </button>
          </div>
          <Say>{copied === address && 'Copied.'}</Say>
        </section>
      ))}
    </>
  );
}

export function PocketPage({ onPeople }: { onPeople: () => void }) {
  const { pocket } = useApp();
  const view = usePocket();
  const { book } = useView();
  const theme = useTheme();
  const { words, problems } = theme;
  const [way, setWay] = useState<Way | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const hold = useHold();
  const opened = useRef(false);

  useEffect(() => {
    if (opened.current) return;
    opened.current = true;
    pocket.open().catch(() => undefined);
  }, [pocket]);

  if (way) return <Send way={way} onBack={() => setWay(null)} onPeople={onPeople} />;

  const run = (work: Promise<void>) => {
    setNote(null);
    work.catch((error: unknown) => setNote(explain(error, theme)));
  };
  const step = view.step && words.steps[view.step];
  return (
    <>
      <Heading>{words.pocket}</Heading>
      <p className="about">{words.pocketAbout}</p>
      {view.phase === 'broken' && (
        <>
          <Say urgent>{problems[view.why ?? 'unknown']}</Say>
          <div className="buttons">
            <button className="main" type="button" onClick={() => location.reload()}>
              Start again
            </button>
          </div>
        </>
      )}
      {view.phase === 'setup' && !view.step && (
        <div className="slip">
          <p>{words.pocketSetupHelp}</p>
          <div className="buttons">
            <button className="main" type="button" onClick={() => run(pocket.setUp())}>
              {words.pocketSetup}
            </button>
          </div>
        </div>
      )}
      {view.phase === 'ready' && view.balance !== null && (
        <>
          <p className="held" {...hold}>
            {amountText(theme, XLM, view.balance)}
          </p>
          <ul className="ways">
            {(['payPrivately', 'fill', 'takeOut'] as const).map((choice) => (
              <li key={choice}>
                <button
                  type="button"
                  className={choice === 'payPrivately' ? 'main' : ''}
                  disabled={choice !== 'fill' && view.balance === 0n}
                  onClick={() => setWay(choice)}
                >
                  {words[choice]}
                </button>
                <small>{choice === 'payPrivately' ? words.unseen : words.seen}</small>
              </li>
            ))}
          </ul>
        </>
      )}
      <Say>{step}</Say>
      <Say urgent>{note}</Say>
      {view.phase === 'ready' && (
        <section>
          <h2>{words.history}</h2>
          {book!.pocketLog.length === 0 ? (
            <p>{words.historyEmpty}</p>
          ) : (
            <ol className="log">
              {book!.pocketLog.map((entry) => (
                <li key={entry.id} className={entry.state}>
                  <When time={entry.time} />
                  <span>
                    {theme.actions[entry.kind]} {entry.other && <Who address={entry.other} />}
                    {entry.state !== 'done' && (
                      <small>
                        {' '}
                        {entry.state === 'going' ? words.working : problems.pocketFailed}
                      </small>
                    )}
                  </span>
                  <b>{amountText(theme, XLM, BigInt(entry.amount))}</b>
                </li>
              ))}
            </ol>
          )}
          <div className="buttons">
            <button
              type="button"
              onClick={() => run(pocket.refresh())}
              disabled={view.step !== null}
            >
              {words.refresh}
            </button>
          </div>
        </section>
      )}
    </>
  );
}

export function Settings() {
  const { wallet, askToPeek } = useApp();
  const view = useView();
  const theme = useTheme();
  const { words } = theme;
  const book = view.book!;
  return (
    <>
      <Heading>{words.settings}</Heading>
      <MyThemes />
      <Field label="Keep the underside showing for">
        {({ id }) => (
          <select
            id={id}
            value={book.peekFor}
            onChange={(event) => {
              const peekFor = Number(event.target.value);
              void wallet.update((old) => ({ ...old, peekFor }));
            }}
          >
            <option value={10}>10 seconds</option>
            <option value={30}>30 seconds</option>
            <option value={120}>2 minutes</option>
            <option value={600}>10 minutes</option>
          </select>
        )}
      </Field>
      <Field label={`${words.lock} after`} help="Counted from the last time you touched anything.">
        {({ id }) => (
          <select
            id={id}
            value={book.lockAfter}
            onChange={(event) => {
              const lockAfter = Number(event.target.value);
              void wallet.update((old) => ({ ...old, lockAfter }));
            }}
          >
            <option value={2}>2 minutes</option>
            <option value={5}>5 minutes</option>
            <option value={20}>20 minutes</option>
            <option value={60}>1 hour</option>
          </select>
        )}
      </Field>
      <PetTick />
      <NamesFile />
      <h2>{words.backOffice}</h2>
      {theme.id === 'real' ? (
        <Security />
      ) : (
        <div className="buttons">
          <button type="button" onClick={askToPeek}>
            Look underneath
          </button>
        </div>
      )}
    </>
  );
}

function PetTick() {
  const { wallet } = useApp();
  const { words } = useTheme();
  // Saving takes a moment. The tick answers at once, and goes back if saving fails.
  const [pet, setPet] = useState(useView().book!.pet !== false);
  return (
    <>
      <label className="tick">
        <input
          type="checkbox"
          checked={pet}
          aria-describedby="pet-help"
          onChange={() => {
            setPet(!pet);
            wallet.update((book) => ({ ...book, pet: !pet })).catch(() => setPet(pet));
          }}
        />
        {words.pet.keep}
      </label>
      <p id="pet-help" className="help">
        {words.pet.keepHelp}
      </p>
    </>
  );
}

/**
 * Saves and loads the names file. It is not in the back office because picking a file can put
 * the page out of sight, and that covers the real details again. Nothing real shows here.
 */
function NamesFile() {
  const { wallet } = useApp();
  const theme = useTheme();
  const { words, problems } = theme;
  const picker = useRef<HTMLInputElement>(null);
  const [said, setSaid] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const tell = (work: Promise<string | null>) => {
    setSaid(null);
    setError(null);
    work.then(setSaid, (problem: unknown) =>
      setError(problem instanceof BadNotes ? problems.copyBad : explain(problem, theme)),
    );
  };
  const sayCopy = (how: Awaited<ReturnType<typeof saveNames>>) =>
    how && (how === 'kept' ? words.copyKept : words.copySaved);
  const load = async (file: File) => {
    if (file.size > LARGEST_FILE) throw new BadNotes();
    await wallet.loadNames(await file.text());
  };
  return (
    <section className="copy">
      <h2>{words.copyTitle}</h2>
      <p>{words.copyHelp}</p>
      <div className="buttons">
        <button type="button" onClick={() => tell(saveNames(wallet).then(sayCopy))}>
          {words.copySave}
        </button>
        <button type="button" onClick={() => picker.current?.click()}>
          {words.copyLoad}
        </button>
        <input
          ref={picker}
          type="file"
          accept=".json,application/json"
          hidden
          onChange={(event) => {
            const file = event.target.files?.[0];
            // Lets the same file be picked again.
            event.target.value = '';
            if (file) tell(load(file).then(() => words.copyLoaded));
          }}
        />
      </div>
      <Say>{said}</Say>
      <Say urgent>{error}</Say>
    </section>
  );
}

type Task = 'phrase' | 'pin' | 'passkey' | 'erase';

function Security() {
  const { wallet, pocket } = useApp();
  const view = useView();
  const theme = useTheme();
  const [task, setTask] = useState<Task | null>(null);
  const [phrase, setPhrase] = useState<string | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const [canPasskey, setCanPasskey] = useState(false);
  const [next, setNext] = useState('');
  const [nextError, setNextError] = useState<string | null>(null);
  useEffect(() => void passkeyPossible().then(setCanPasskey), []);

  const choose = (choice: Task) => {
    setTask(task === choice ? null : choice);
    setPhrase(null);
    setSaid(null);
  };
  const act: Record<Task, (how: How) => Promise<void>> = {
    phrase: async (how) => setPhrase(await wallet.readPhrase(how)),
    pin: async (how) => {
      const problem = pinProblem(next);
      if (problem) return setNextError(PIN_WORDS[problem]);
      await wallet.setPin(how, next);
      setNext('');
      setNextError(null);
      setTask(null);
      setSaid('Your new PIN or passphrase is set.');
    },
    passkey: async (how) => {
      if (!('pin' in how)) return;
      await wallet.addPasskey(how.pin, wordsOf(view).words.title);
      setTask(null);
      setSaid('You can now unlock with your fingerprint or face.');
    },
    erase: async (how) => {
      await wallet.confirm(how);
      await pocket.close();
      await clearPocketStorage();
      await wallet.erase();
    },
  };
  const tasks: [Task, string, string][] = [
    [
      'phrase',
      'Show my recovery phrase',
      'Anyone who sees these words can take everything. Check who is around you.',
    ],
    ['pin', 'Change my PIN or passphrase', 'Type the new one first, then the one you use now.'],
    ...(canPasskey && !view.hasPasskey
      ? ([
          ['passkey', 'Unlock with fingerprint or face', 'Your PIN or passphrase keeps working.'],
        ] as [Task, string, string][])
      : []),
    [
      'erase',
      'Remove this wallet from the device',
      'Without your recovery phrase you can not get it back.',
    ],
  ];
  return (
    <div className="security">
      {tasks.map(([id, title, about]) => (
        <section key={id}>
          <button type="button" aria-expanded={task === id} onClick={() => choose(id)}>
            {title}
          </button>
          {task === id && (
            <div className="slip">
              <p>{about}</p>
              {id === 'pin' && (
                <Field label="New PIN or passphrase" help={PIN_HELP} error={nextError}>
                  {({ id: field, describedBy, invalid }) => (
                    <input
                      id={field}
                      type="password"
                      autoComplete="new-password"
                      value={next}
                      onChange={(event) => setNext(event.target.value)}
                      aria-describedby={describedBy}
                      aria-invalid={invalid}
                    />
                  )}
                </Field>
              )}
              {id === 'phrase' && phrase ? (
                <ol className="phrase" translate="no">
                  {phrase.split(' ').map((word, index) => (
                    <li key={index}>{word}</li>
                  ))}
                </ol>
              ) : (
                <CodeForm action={title} onAnswer={act[id]} />
              )}
            </div>
          )}
        </section>
      ))}
      {view.hasPasskey && (
        <button type="button" onClick={() => void wallet.dropPasskey()}>
          Stop using fingerprint or face
        </button>
      )}
      <Say>{said}</Say>
      <p className="help">
        {theme.words.title} runs on Stellar&apos;s testnet. The money in it is test money.
      </p>
    </div>
  );
}

export { PIN_HELP, PIN_WORDS };
