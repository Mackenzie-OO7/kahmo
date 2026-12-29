import { useState, type SubmitEvent } from 'react';
import { themes, type ThemeId } from '@kahmo/disguise';
import { checkPhrase, newPhrase, tidyPhrase } from '../keys/derive.ts';
import { pinProblem } from '../keys/pin.ts';
import { useApp, useView } from './app.ts';
import { Field, Heading, Say } from './parts.tsx';
import { PIN_HELP, PIN_WORDS } from './Pages.tsx';
import { Find } from './sea/art.tsx';
import { Rack } from './timber/art.tsx';

type Stage = 'welcome' | 'words' | 'check' | 'restore' | 'pin';

/** Three different positions, picked fairly. */
function pickThree(): number[] {
  const picked = new Set<number>();
  while (picked.size < 3) picked.add(crypto.getRandomValues(new Uint8Array(1))[0]! % 24);
  return [...picked].sort((a, b) => a - b);
}

/** First use. This part uses plain words, because a recovery phrase must not be misunderstood. */
export function Setup() {
  const { wallet } = useApp();
  const view = useView();
  const [stage, setStage] = useState<Stage>('welcome');
  const [phrase, setPhrase] = useState('');
  const [asked, setAsked] = useState<number[]>([]);
  const [answers, setAnswers] = useState<string[]>(['', '', '']);
  const [wrong, setWrong] = useState<number[]>([]);
  const [typed, setTyped] = useState('');
  const [pins, setPins] = useState(['', '']);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const to = (next: Stage) => {
    setError(null);
    setStage(next);
  };

  if (stage === 'welcome')
    return (
      <div className="setup welcome">
        <Heading>Kahmo</Heading>
        <p className="lead">
          Privacy is not just for transactions, it&apos;s for usage too. Pick what other people see
          on your screen.
        </p>
        <fieldset className="scenes doors">
          <legend className="sr">What other people see</legend>
          {(['timber', 'sea'] as ThemeId[]).map((id) => (
            <label key={id} className={`scene ${id}`}>
              <input
                type="radio"
                name="scene"
                checked={view.theme === id}
                onChange={() => void wallet.setTheme(id)}
              />
              {id === 'timber' ? <Rack goods="usdc" amount={400_000_000n} /> : <Find goods="xlm" />}
              <span>{themes[id].words.title}</span>
            </label>
          ))}
        </fieldset>
        <p className="warning">
          <strong>This version is for testing.</strong> It runs on Stellar&apos;s testnet with test
          money. Do not use a recovery phrase that holds real money.
        </p>
        <div className="buttons">
          <button
            type="button"
            className="main"
            onClick={() => {
              setPhrase(newPhrase());
              setAsked(pickThree());
              setAnswers(['', '', '']);
              to('words');
            }}
          >
            Make a new wallet
          </button>
          <button type="button" onClick={() => to('restore')}>
            I have a recovery phrase
          </button>
        </div>
      </div>
    );

  if (stage === 'words')
    return (
      <div className="setup" key="words">
        <Heading>Write these 24 words down</Heading>
        <p>
          On paper, in this order. They are the only way back in if this device is lost. Anyone who
          has them can take your money, so do not photograph them or save them online.
        </p>
        <ol className="phrase" translate="no">
          {phrase.split(' ').map((word, index) => (
            <li key={index}>{word}</li>
          ))}
        </ol>
        <div className="buttons">
          <button type="button" className="main" onClick={() => to('check')}>
            I have written them down
          </button>
          <button type="button" onClick={() => to('welcome')}>
            Back
          </button>
        </div>
      </div>
    );

  if (stage === 'check') {
    const check = (event: SubmitEvent) => {
      event.preventDefault();
      const words = phrase.split(' ');
      const bad = asked.filter((place, i) => tidyPhrase(answers[i]!) !== words[place]);
      setWrong(bad);
      if (bad.length === 0) to('pin');
    };
    return (
      <form className="setup" key="check" onSubmit={check} noValidate>
        <Heading>Check your paper</Heading>
        <p>Type these three words from what you wrote down.</p>
        {asked.map((place, i) => (
          <Field
            key={place}
            label={`Word ${place + 1}`}
            error={
              wrong.includes(place)
                ? `That is not word ${place + 1}. Look at your paper again.`
                : null
            }
          >
            {({ id, describedBy, invalid }) => (
              <input
                id={id}
                value={answers[i]}
                autoComplete="off"
                autoCapitalize="off"
                spellCheck={false}
                onChange={(event) =>
                  setAnswers(answers.map((old, at) => (at === i ? event.target.value : old)))
                }
                aria-describedby={describedBy}
                aria-invalid={invalid}
              />
            )}
          </Field>
        ))}
        <div className="buttons">
          <button type="submit" className="main">
            Check
          </button>
          <button type="button" onClick={() => to('words')}>
            Show me the words again
          </button>
        </div>
        <Say urgent>{wrong.length > 0 && 'Something does not match.'}</Say>
      </form>
    );
  }

  if (stage === 'restore') {
    const restore = (event: SubmitEvent) => {
      event.preventDefault();
      const tidy = tidyPhrase(typed);
      const result = checkPhrase(tidy);
      if (!result.ok)
        return setError(
          result.problem === 'length'
            ? 'A recovery phrase has 12 or 24 words.'
            : result.problem === 'word'
              ? `Word ${result.word} is not on the list of words. Check the spelling.`
              : 'The words are real, but they do not belong together. Check the order.',
        );
      setPhrase(tidy);
      setTyped('');
      to('pin');
    };
    return (
      <form className="setup" key="restore" onSubmit={restore} noValidate>
        <Heading>Type your recovery phrase</Heading>
        <Field
          label="Recovery phrase"
          help="All the words with spaces between them. Your made-up names come back too. If you saved a names file, load it in the settings afterwards."
          error={error}
        >
          {({ id, describedBy, invalid }) => (
            <textarea
              id={id}
              rows={4}
              value={typed}
              autoComplete="off"
              autoCapitalize="off"
              spellCheck={false}
              onChange={(event) => setTyped(event.target.value)}
              aria-describedby={describedBy}
              aria-invalid={invalid}
            />
          )}
        </Field>
        <div className="buttons">
          <button type="submit" className="main">
            Continue
          </button>
          <button type="button" onClick={() => to('welcome')}>
            Back
          </button>
        </div>
      </form>
    );
  }

  const finish = async (event: SubmitEvent) => {
    event.preventDefault();
    if (busy) return;
    const problem = pinProblem(pins[0]!);
    if (problem) return setError(PIN_WORDS[problem]);
    if (pins[0] !== pins[1]) return setError('The two do not match.');
    setBusy(true);
    try {
      await wallet.create(phrase, pins[0]!);
      void wallet.refresh();
    } catch {
      setError('This browser would not save the wallet. Private windows often do that.');
      setBusy(false);
    }
  };
  return (
    <form className="setup" key="pin" onSubmit={(event) => void finish(event)} noValidate>
      <Heading>Choose a PIN or passphrase</Heading>
      <p>It locks the wallet on this device. You will type it to open the app and to send money.</p>
      <Field label="PIN or passphrase" help={PIN_HELP} error={error}>
        {({ id, describedBy, invalid }) => (
          <input
            id={id}
            type="password"
            autoComplete="new-password"
            value={pins[0]}
            onChange={(event) => setPins([event.target.value, pins[1]!])}
            aria-describedby={describedBy}
            aria-invalid={invalid}
          />
        )}
      </Field>
      <Field label="Type it again">
        {({ id }) => (
          <input
            id={id}
            type="password"
            autoComplete="new-password"
            value={pins[1]}
            onChange={(event) => setPins([pins[0]!, event.target.value])}
          />
        )}
      </Field>
      <div className="buttons">
        <button type="submit" className="main" aria-disabled={busy}>
          {busy ? 'One moment' : 'Finish'}
        </button>
      </div>
    </form>
  );
}
