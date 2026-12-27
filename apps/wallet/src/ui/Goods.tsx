import { useEffect, useId, useState, type SubmitEvent } from 'react';
import { spareGoods, SPARES, themes, type Art, type ProblemKey } from '@kahmo/disguise';
import { slotTaken, wornBy } from '../state/book.ts';
import type { TokenName } from '../state/wallet.ts';
import type { TokenFacts } from '../stellar/horizon.ts';
import { assetId, imitates, KNOWN, knownFor, parseToken, type Asset } from '../stellar/network.ts';
import { holdingOf, type Holding } from '../stellar/payment.ts';
import { artOf, explain, settledProblem, useApp, useTheme, useView } from './app.ts';
import { amountText, CodeForm, Field, FullAddress, Heading, Say } from './parts.tsx';
import { Find } from './sea/art.tsx';
import { Rack } from './timber/art.tsx';

/** A small drawing of the goods, in whichever look is on. */
function Sample({ art }: { art: Art }) {
  const { theme } = useView();
  return theme === 'timber' ? <Rack goods={art} amount={400_000_000n} /> : <Find goods={art} />;
}

/** Tokens the wallet holds, and room for more. */
export function GoodsPage() {
  const { go, about } = useApp();
  const { account, book } = useView();
  const { words, problems } = useTheme();
  const [said, setSaid] = useState<string | null>(null);
  // While this page itself is sending, the form stays and says so.
  const [sending, setSending] = useState(false);
  const stuck = book!.outbox !== null && !sending;
  return (
    <>
      <Heading>{words.manage}</Heading>
      <Say>{stuck ? problems.waiting : said}</Say>
      <ul className="people stores">
        {account?.holdings.map((holding) => (
          <Store
            key={assetId(holding.asset)}
            holding={holding}
            onSending={setSending}
            onDone={setSaid}
          />
        ))}
      </ul>
      {account && !stuck && <NewGoods onSending={setSending} onDone={setSaid} />}
      {!account && <p>{words.notOpen}.</p>}
      <div className="buttons">
        <button
          type="button"
          onClick={() => (about.crate ? go('crate', { crate: about.crate }) : go('home'))}
        >
          Back
        </button>
      </div>
    </>
  );
}

/** What stopped a change to the racks, in words that fit it. */
const shelfWords = (problem: ProblemKey | null): ProblemKey | null =>
  problem === 'refused' ? 'goodsRefused' : problem;

interface Told {
  onSending: (sending: boolean) => void;
  onDone: (said: string) => void;
}

function Store({ holding, onSending, onDone }: { holding: Holding } & Told) {
  const { wallet } = useApp();
  const { book } = useView();
  const theme = useTheme();
  const { words, problems } = theme;
  const { asset, balance, locked, authorized } = holding;
  const [name, setName] = useState<TokenName | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [clearing, setClearing] = useState(false);
  const why = useId();
  const save = (event: SubmitEvent) => {
    event.preventDefault();
    if (!name) return;
    wallet.nameToken(asset, name).then(
      () => {
        setError(null);
        setName(null);
        onDone('The new name is saved.');
      },
      (problem: unknown) => setError(explain(problem, theme)),
    );
  };
  return (
    <li>
      <details>
        <summary>
          <Sample art={artOf(book!, asset)} />
          <span className="who">{amountText(theme, asset, balance)}</span>
        </summary>
        {theme.id === 'real' && asset.issuer && <FullAddress address={asset.issuer} />}
        {!authorized && <p>{words.goodsNotCleared}</p>}
        <form onSubmit={save} noValidate>
          <NamePicker asset={asset} value={name} onChange={setName} error={error} />
          <div className="buttons">
            <button type="submit" aria-disabled={!name}>
              Save the name
            </button>
            {asset.issuer && !clearing && (
              <button
                type="button"
                className="danger"
                aria-disabled={balance > 0n || locked > 0n}
                aria-describedby={balance > 0n || locked > 0n ? why : undefined}
                onClick={() => balance === 0n && locked === 0n && setClearing(true)}
              >
                {words.clearOut}
              </button>
            )}
          </div>
          {asset.issuer && (balance > 0n || locked > 0n) && (
            <p className="help" id={why}>
              {problems.goodsNotEmpty}
            </p>
          )}
        </form>
        {clearing && (
          <CodeForm
            action={words.clearOut}
            onAnswer={async (how) => {
              onSending(true);
              const settled = await wallet.removeShelf(how, asset).finally(() => onSending(false));
              const problem = shelfWords(settledProblem(settled));
              onDone(problem ? problems[problem] : 'Done.');
              setClearing(false);
            }}
          >
            <button type="button" onClick={() => setClearing(false)}>
              Keep it
            </button>
          </CodeForm>
        )}
      </details>
    </li>
  );
}

/** Choose spare goods with their drawing, or type a name. Taken ones are left out. */
function NamePicker(props: {
  asset: Asset;
  value: TokenName | null;
  onChange: (name: TokenName | null) => void;
  error: string | null;
  /** For a new token: let the app choose. */
  canLeave?: boolean;
}) {
  const { asset, value, onChange, error, canLeave } = props;
  const { theme: look, book } = useView();
  const { words } = useTheme();
  const group = useId();
  const [text, setText] = useState('');
  const id = assetId(asset);
  const now = wornBy(book!, id, look)?.many;
  const usual = knownFor(asset)?.goods;
  const spares = Array.from({ length: SPARES }, (_, slot) => slot)
    .filter((slot) => !slotTaken(book!, id, slot))
    .map((slot) => ({ slot, many: spareGoods(themes[look], slot).many }))
    .filter(({ many }) => many !== now);
  const typing = value !== null && value !== 'usual' && 'typed' in value;
  return (
    <>
      <fieldset className="field picks">
        <legend>{words.goodsName}</legend>
        {canLeave && (
          <label>
            <input
              type="radio"
              name={group}
              checked={value === null}
              onChange={() => onChange(null)}
            />
            <span>{words.pickForMe}</span>
          </label>
        )}
        {usual && themes[look].goods[usual].many !== now && (
          <label>
            <input
              type="radio"
              name={group}
              checked={value === 'usual'}
              onChange={() => onChange('usual')}
            />
            <Sample art={usual} />
            <span>{themes[look].goods[usual].many}</span>
          </label>
        )}
        {spares.map(({ slot, many }) => (
          <label key={slot}>
            <input
              type="radio"
              name={group}
              checked={
                value !== null && value !== 'usual' && 'slot' in value && value.slot === slot
              }
              onChange={() => onChange({ slot })}
            />
            <Sample art={slot} />
            <span>{many}</span>
          </label>
        ))}
        <label>
          <input
            type="radio"
            name={group}
            checked={typing}
            onChange={() => onChange({ typed: text })}
          />
          <span>{words.ownName}</span>
        </label>
      </fieldset>
      {typing ? (
        <Field label={words.ownName} help={words.ownNameHelp} error={error}>
          {({ id: input, describedBy, invalid }) => (
            <input
              id={input}
              value={text}
              autoComplete="off"
              onChange={(event) => {
                setText(event.target.value);
                onChange({ typed: event.target.value });
              }}
              aria-describedby={describedBy}
              aria-invalid={invalid}
            />
          )}
        </Field>
      ) : (
        error && <p className="error">{error}</p>
      )}
    </>
  );
}

type Found = { asset: Asset; facts: TokenFacts | null };

function NewGoods({ onSending, onDone }: Told) {
  const { wallet, about } = useApp();
  const { account, book } = useView();
  // Someone sent these in a crate, so the user does not have to copy anything.
  const wanted = about.asset && !holdingOf(account!, about.asset) ? about.asset : null;
  const theme = useTheme();
  const { words, problems } = theme;
  const [code, setCode] = useState(wanted?.code ?? '');
  const [maker, setMaker] = useState(wanted?.issuer ?? '');
  const [errors, setErrors] = useState<{ code?: string; maker?: string }>({});
  const [busy, setBusy] = useState(false);
  const [found, setFound] = useState<Found | null>(
    wanted && knownFor(wanted) ? { asset: wanted, facts: null } : null,
  );
  const missing = KNOWN.filter(({ asset }) => !holdingOf(account!, asset));

  const look = async (event: SubmitEvent) => {
    event.preventDefault();
    if (busy) return;
    const parsed = parseToken(code, maker);
    if (!parsed.ok) {
      if (parsed.at === 'code') return setErrors({ code: problems.goodsCodeBad });
      if (parsed.problem === 'secret') {
        setMaker('');
        setCode('');
      }
      const problem = {
        empty: problems.addressInvalid,
        invalid: problems.addressInvalid,
        secret: problems.addressSecret,
        contract: problems.addressContract,
        shared: problems.addressShared,
      }[parsed.problem];
      return setErrors({ maker: problem });
    }
    const { asset } = parsed;
    if (asset.issuer === book!.mainAddress) return setErrors({ maker: problems.goodsOwn });
    if (holdingOf(account!, asset)) return setErrors({ code: problems.goodsHeld });
    setErrors({});
    setBusy(true);
    try {
      const facts = await wallet.lookUp(asset);
      if (facts) setFound({ asset, facts });
      else setErrors({ maker: problems.goodsMakerMissing });
    } catch (error) {
      setErrors({ maker: explain(error, theme) });
    } finally {
      setBusy(false);
    }
  };

  if (found)
    return (
      <Check
        found={found}
        onSending={onSending}
        onBack={() => setFound(null)}
        onAdded={(said) => {
          setFound(null);
          setCode('');
          setMaker('');
          onDone(said);
        }}
      />
    );
  // The two fields give the token away, so they only show while someone looks underneath.
  const covered = theme.id === 'real' ? undefined : 'hidden-text';
  return (
    <form className="slip add" onSubmit={(event) => void look(event)} noValidate aria-busy={busy}>
      <h2>{words.addGoods}</h2>
      {missing.length > 0 && (
        <div className="buttons">
          {missing.map(({ asset }) => (
            <button
              key={assetId(asset)}
              type="button"
              onClick={() => setFound({ asset, facts: null })}
            >
              {theme.token(asset).many}
            </button>
          ))}
        </div>
      )}
      <Field label={words.goodsCode} help={words.goodsCodeHelp} error={errors.code}>
        {({ id, describedBy, invalid }) => (
          <input
            id={id}
            className={covered}
            value={code}
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            onChange={(event) => setCode(event.target.value)}
            aria-describedby={describedBy}
            aria-invalid={invalid}
          />
        )}
      </Field>
      <Field label={words.goodsMaker} error={errors.maker}>
        {({ id, describedBy, invalid }) => (
          <input
            id={id}
            className={covered}
            value={maker}
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            onChange={(event) => setMaker(event.target.value)}
            aria-describedby={describedBy}
            aria-invalid={invalid}
          />
        )}
      </Field>
      <div className="buttons">
        <button className="main" type="submit" aria-disabled={busy}>
          {busy ? 'One moment' : words.lookUp}
        </button>
      </div>
    </form>
  );
}

/** Shows what was found, asks the user to compare it, then gives it a name and adds it. */
function Check(props: {
  found: Found;
  onSending: (sending: boolean) => void;
  onBack: () => void;
  onAdded: (said: string) => void;
}) {
  const { found, onSending, onBack, onAdded } = props;
  const { asset, facts } = found;
  const { wallet, askToPeek } = useApp();
  const theme = useTheme();
  const { words, problems } = theme;
  const [compared, setCompared] = useState(facts === null);
  const [name, setName] = useState<TokenName | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (compared) wallet.hide();
  }, [compared, wallet]);

  return (
    <section className="slip first">
      <h2>{words.addGoods}</h2>
      {!compared && facts && (
        <>
          <p>{words.goodsFound}</p>
          {theme.id === 'real' ? (
            <>
              <Facts asset={asset} facts={facts} />
              <button
                className="main"
                type="button"
                onClick={() => {
                  wallet.markCompared(asset);
                  setCompared(true);
                }}
              >
                {words.goodsRight}
              </button>
            </>
          ) : (
            <button className="main" type="button" onClick={askToPeek}>
              Look underneath
            </button>
          )}
        </>
      )}
      {compared && (
        <>
          <NamePicker asset={asset} value={name} onChange={setName} error={error} canLeave />
          <p className="help">
            This keeps half of one {theme.goods.xlm.one} back until you clear it out again.
          </p>
          <CodeForm
            action={words.makeRoom}
            onAnswer={async (how) => {
              setError(null);
              onSending(true);
              const settled = await wallet
                .addShelf(how, asset, name ?? undefined)
                .catch((problem: unknown) => {
                  if (name) setError(explain(problem, theme));
                  throw problem;
                })
                .finally(() => onSending(false));
              const problem = shelfWords(settledProblem(settled));
              onAdded(problem ? problems[problem] : 'Done. There is room for it now.');
            }}
          />
        </>
      )}
      <div className="buttons">
        <button type="button" onClick={onBack}>
          Back
        </button>
      </div>
    </section>
  );
}

/** The real details, in plain words. Only ever drawn while someone looks underneath. */
function Facts({ asset, facts }: { asset: Asset; facts: TokenFacts }) {
  const like = imitates(asset);
  const powers = [
    facts.needsApproval && 'must approve your account before you can receive it',
    facts.canFreeze && 'can freeze what you hold',
    facts.canTakeBack && 'can take it back from you',
  ].filter((power) => typeof power === 'string');
  return (
    <>
      {like && (
        <p className="error" role="alert">
          This is not the {like.name} this app knows. Another issuer made it. Anyone can make a
          token with any code, so only add it if you are sure of the issuer.
        </p>
      )}
      <dl className="summary">
        <div>
          <dt>Token code</dt>
          <dd className="count">{asset.code}</dd>
        </div>
        <div>
          <dt>Accounts that added it</dt>
          <dd>{facts.holders.toLocaleString()}</dd>
        </div>
        <div>
          <dt>Website it claims, not checked</dt>
          <dd>{facts.site || 'none'}</dd>
        </div>
      </dl>
      <p>
        {powers.length > 0
          ? `The issuer ${powers.join(', and ')}.`
          : 'The issuer can not freeze it or take it back today.'}
        {!facts.rulesFixed && ' The issuer can still change these rules.'}
      </p>
      <h3>Issuer</h3>
      <FullAddress address={asset.issuer!} />
    </>
  );
}
