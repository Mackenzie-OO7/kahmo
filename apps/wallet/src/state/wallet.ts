import { Keypair } from '@stellar/stellar-sdk/base';
import { BadTheme, createNames, sameName, tidyGoodsName, tidyName } from '@kahmo/disguise';
import { accountSeed, checkPhrase, nameSecret, phraseToSeed } from '../keys/derive.ts';
import { makePasskey, readPasskey } from '../keys/passkey.ts';
import { waitAfter } from '../keys/pin.ts';
import {
  addPasskey,
  changePin,
  createVault,
  openEveryday,
  removePasskey,
  seal,
  verify,
  withPhrase,
  WrongPin,
  type Unlock,
  type VaultRecord,
} from '../keys/vault.ts';
import { fromBase64, randomBytes, toBase64, wipe } from '../lib/bytes.ts';
import { toDecimal, type Stroops } from '../lib/money.ts';
import {
  Unreachable,
  type HistoryEntry,
  type Horizon,
  type TokenFacts,
} from '../stellar/horizon.ts';
import {
  buildCrate,
  buildOpen,
  canOpen,
  crateProblem,
  openProblem,
  type Crate,
  type CrateProblem,
  type OpenProblem,
} from '../stellar/crates.ts';
import { assetId, knownFor, sameAsset, type Asset } from '../stellar/network.ts';
import { deliver, follow, outgoing, type Outgoing, type Settled } from '../stellar/outbox.ts';
import {
  buildPayment,
  buildShelf,
  holdingOf,
  paymentProblem,
  shelfProblem,
  type AccountState,
  type PaymentPlan,
  type PaymentProblem,
  type ShelfProblem,
} from '../stellar/payment.ts';
import {
  findPerson,
  freeSlot,
  nameTaken,
  newNames,
  packBook,
  putDress,
  putPerson,
  unpackBook,
  type Book,
} from './book.ts';
import type { CopyFile } from './copyFile.ts';
import { MOST_SKINS, wearable, type Saved } from './skins.ts';
import type { Disk, Tries } from './disk.ts';
import { packNotes, readNotes, withNotes } from './notes.ts';

export class TooSoon extends Error {
  constructor(readonly until: number) {
    super('too many tries');
    this.name = 'TooSoon';
  }
}

export type NameProblem = 'goodsNameBad' | 'goodsNameTells' | 'goodsNameTaken';

/** What to call a token: its usual goods, spare goods by number, or the user's own words. */
export type TokenName = 'usual' | { slot: number } | { typed: string };

export class CannotPay extends Error {
  constructor(
    readonly problem:
      | PaymentProblem
      | ShelfProblem
      | NameProblem
      | CrateProblem
      | OpenProblem
      | 'crateGone'
      | 'abroadDecimals'
      | 'abroadPrice'
      | 'busy',
  ) {
    super(problem);
    this.name = 'CannotPay';
  }
}

export type How = { pin: string } | { passkey: true };

export interface View {
  phase: 'starting' | 'new' | 'locked' | 'open';
  /** The id of the look that is on. */
  theme: string;
  /** Themes the user saved, besides the two that come with the app. */
  skins: readonly Saved[];
  hasPasskey: boolean;
  book: Book | null;
  /** Undefined until the first answer. Null when the account is not on the ledger yet. */
  account: AccountState | null | undefined;
  history: readonly HistoryEntry[];
  /** Crates waiting to be opened, and the user's own that nobody opened yet. */
  crates: readonly Crate[];
  /** When the account was last read, or null if the last read failed. */
  readAt: number | null;
  offline: boolean;
  /** Names for accounts seen in history but not saved. */
  strangers: Record<string, string>;
  /** While this is in the future, real details may be shown. */
  realUntil: number;
}

export interface Tools {
  disk: Disk;
  copy: CopyFile;
  horizon: Horizon;
  poolId: string;
  readTheme(): string;
  writeTheme(theme: string): void;
  /** Themes found on the device. */
  skins?: readonly Saved[];
}

const EMPTY = {
  book: null,
  account: undefined,
  history: [],
  crates: [],
  readAt: null,
  offline: false,
  strangers: {},
  realUntil: 0,
} as const;

/** The look to show for an id. A theme that is not here any more falls back to the first one. */
const worn = (id: string, skins: readonly Saved[]): string =>
  id === 'sea' || skins.some(({ skin }) => skin.id === id) ? id : 'timber';

const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** The whole wallet, without any screen. Screens read `view` and call methods. */
export class Wallet {
  view: View;
  #vault: VaultRecord | null = null;
  #everydayKey: CryptoKey | null = null;
  #names: Awaited<ReturnType<typeof createNames>> | null = null;
  #listeners = new Set<() => void>();
  #writing: Promise<unknown> = Promise.resolve();
  #copying: Promise<unknown> = Promise.resolve();
  /** Tokens whose real details the user has compared. Forgotten on every lock. */
  #compared = new Set<string>();
  /** Goes up on every lock, so late answers can't leak into a locked screen. */
  #round = 0;

  constructor(readonly tools: Tools) {
    const skins = tools.skins ?? [];
    this.view = {
      ...EMPTY,
      phase: 'starting',
      skins,
      theme: worn(tools.readTheme(), skins),
      hasPasskey: false,
    };
  }

  subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => void this.#listeners.delete(listener);
  };

  #set(change: Partial<View>): void {
    this.view = { ...this.view, ...change };
    for (const listener of this.#listeners) listener();
  }

  async start(): Promise<void> {
    this.#vault = await this.tools.disk.readVault();
    this.#set({
      phase: this.#vault ? 'locked' : 'new',
      hasPasskey: Boolean(this.#vault?.passkey),
    });
  }

  // Keys

  async create(phrase: string, pin: string): Promise<void> {
    if (this.#vault) throw new Error('a wallet is already here');
    if (!checkPhrase(phrase).ok) throw new Error('bad phrase');
    const seed = phraseToSeed(phrase);
    const [main, pocket, names] = [accountSeed(seed, 0), accountSeed(seed, 1), nameSecret(seed)];
    try {
      const book: Book = {
        v: 1,
        mainAddress: Keypair.fromRawEd25519Seed(main).publicKey(),
        pocketAddress: Keypair.fromRawEd25519Seed(pocket).publicKey(),
        pocketSeed: toBase64(pocket),
        nameSecret: toBase64(names),
        pocketStoreKey: toBase64(randomBytes(32)),
        theme: this.view.theme,
        peekFor: 10,
        lockAfter: 5,
        people: [],
        tokens: [],
        outbox: null,
        pocketReady: false,
        pocketLog: [],
        pocketExpected: null,
      };
      const vault = await createVault(pin, phrase, packBook(book));
      await this.tools.disk.writeVault(vault);
      await this.tools.disk.writeTries({ failures: 0, until: 0 });
      this.#vault = vault;
    } finally {
      wipe(seed, main, pocket, names);
    }
    await this.unlock({ pin });
  }

  /** Every PIN check goes through here, so the waiting time can't be skipped. */
  async #ask<T>(how: How, use: (vault: VaultRecord, unlock: Unlock) => Promise<T>): Promise<T> {
    const vault = this.#vault;
    if (!vault) throw new Error('no wallet');
    if ('passkey' in how) {
      if (!vault.passkey) throw new WrongPin();
      const secret = await readPasskey(vault.passkey);
      try {
        return await use(vault, { passkeySecret: secret });
      } finally {
        wipe(secret);
      }
    }
    const tries = await this.tools.disk.readTries();
    if (Date.now() < tries.until) throw new TooSoon(tries.until);
    // Counted before checking. Closing the page half way can't buy a free guess.
    const failures = tries.failures + 1;
    const next: Tries = { failures, until: Date.now() + waitAfter(failures) };
    await this.tools.disk.writeTries(next);
    let wrong = false;
    try {
      return await use(vault, how);
    } catch (error) {
      wrong = error instanceof WrongPin;
      throw error;
    } finally {
      if (!wrong) await this.tools.disk.writeTries({ failures: 0, until: 0 });
    }
  }

  async unlock(how: How): Promise<void> {
    const { key, plain } = await this.#ask(how, openEveryday);
    const book = unpackBook(plain);
    wipe(plain);
    this.#everydayKey = key;
    this.#names = await createNames(fromBase64(book.nameSecret));
    this.#set({ ...EMPTY, phase: 'open', book, theme: worn(book.theme, this.view.skins) });
  }

  lock(): void {
    if (this.view.phase !== 'open') return;
    this.#round++;
    this.#everydayKey = null;
    this.#names = null;
    this.#compared.clear();
    this.#set({ ...EMPTY, phase: 'locked' });
  }

  /** Shows real details for a while, after checking who is asking. */
  async peek(how: How, ms = this.view.book!.peekFor * 1000): Promise<void> {
    const round = this.#round;
    await this.#ask(how, verify);
    if (round === this.#round) this.#set({ realUntil: Date.now() + ms });
  }

  /** Checks who is asking, and nothing more. */
  confirm(how: How): Promise<void> {
    return this.#ask(how, verify);
  }

  hide(): void {
    if (this.view.realUntil) this.#set({ realUntil: 0 });
  }

  readPhrase(how: How): Promise<string> {
    return this.#ask(how, (vault, unlock) => withPhrase(vault, unlock, (phrase) => phrase));
  }

  async setPin(how: How, pin: string): Promise<void> {
    await this.#keep(await this.#ask(how, (vault, unlock) => changePin(vault, unlock, pin)));
  }

  async addPasskey(pin: string, label: string): Promise<void> {
    await this.#ask({ pin }, verify);
    const passkey = await makePasskey(label);
    try {
      await this.#keep(await addPasskey(this.#vault!, { pin }, passkey));
    } finally {
      wipe(passkey.secret);
    }
  }

  async dropPasskey(): Promise<void> {
    await this.#keep(removePasskey(this.#vault!));
  }

  async #keep(vault: VaultRecord): Promise<void> {
    // The everyday box may have been saved while the PIN was being worked out.
    await this.#inOrder(async () => {
      const merged = { ...vault, everyday: this.#vault!.everyday };
      await this.tools.disk.writeVault(merged);
      this.#vault = merged;
    });
    this.#set({ hasPasskey: Boolean(vault.passkey) });
  }

  async erase(): Promise<void> {
    this.lock();
    await this.#inOrder(() => this.tools.disk.erase());
    this.#vault = null;
    this.tools.writeTheme(worn(this.view.theme, []));
    this.#set({
      ...EMPTY,
      phase: 'new',
      hasPasskey: false,
      skins: [],
      theme: worn(this.view.theme, []),
    });
  }

  // Saved details

  #inOrder<T>(work: () => Promise<T>): Promise<T> {
    const next = this.#writing.then(work, work);
    this.#writing = next.catch(() => undefined);
    return next;
  }

  /** Changes the book and resolves once it is on disk. Changes run one after another. */
  async update(change: (book: Book) => Book): Promise<Book> {
    const { people, tokens } = this.view.book ?? {};
    const saved = await this.#inOrder(async () => {
      const [key, book] = [this.#everydayKey, this.view.book];
      if (!key || !book) throw new Error('locked');
      const next = change(book);
      const vault = { ...this.#vault!, everyday: await seal(key, 'everyday', packBook(next)) };
      await this.tools.disk.writeVault(vault);
      this.#vault = vault;
      if (this.#everydayKey === key) this.#set({ book: next });
      return next;
    });
    if (saved.people !== people || saved.tokens !== tokens) this.#freshenCopy();
    if (saved.people !== people) await this.#settleStrangers();
    return saved;
  }

  // Themes

  async setTheme(id: string): Promise<void> {
    const theme = worn(id, this.view.skins);
    this.tools.writeTheme(theme);
    this.#set({ theme });
    if (this.view.phase === 'open') await this.update((book) => ({ ...book, theme }));
  }

  /** Keeps a theme on this device. One with the same id takes the place of the old one. */
  async saveSkin(file: unknown, library: boolean): Promise<Saved> {
    const saved = wearable({ file, library });
    const others = this.view.skins.filter(({ skin }) => skin.id !== saved.skin.id);
    const old = this.view.skins.find(({ skin }) => skin.id === saved.skin.id);
    // Somebody else's theme must not quietly replace the user's own, or the other way round.
    if (old && old.library !== library)
      throw new BadTheme(`You already have a theme with the id "${old.skin.id}". Remove it first.`);
    if (others.length >= MOST_SKINS)
      throw new BadTheme(`${MOST_SKINS} is the most you can keep. Remove one first.`);
    await this.#keepSkins([...others, saved]);
    return saved;
  }

  async dropSkin(id: string): Promise<void> {
    if (this.view.theme === id) await this.setTheme('timber');
    await this.#keepSkins(this.view.skins.filter(({ skin }) => skin.id !== id));
  }

  async #keepSkins(skins: readonly Saved[]): Promise<void> {
    await this.tools.disk.writeSkins(skins.map(({ file, library }) => ({ file, library })));
    this.#set({ skins });
  }

  // People

  /** The name to show for an address. Always exists for anyone in history or the book. */
  nameOf(address: string): string {
    const saved = this.view.book && findPerson(this.view.book, address)?.name;
    return saved ?? this.view.strangers[address] ?? '';
  }

  async #nameStrangers(
    addresses: readonly (string | null)[],
    known = this.view.strangers,
  ): Promise<void> {
    const strangers = { ...known };
    for (const address of new Set(addresses)) {
      const book = this.view.book;
      if (!address || !book || !this.#names) continue;
      if (findPerson(book, address) || strangers[address]) continue;
      strangers[address] = await this.suggestName(address, Object.values(strangers));
    }
    if (this.view.book) this.#set({ strangers });
  }

  /** Someone saved may now have a stranger's name, or a saved person may be a stranger again. */
  async #settleStrangers(): Promise<void> {
    const { book, strangers, history, crates } = this.view;
    if (!book) return;
    const kept = Object.entries(strangers).filter(
      ([address, name]) => !findPerson(book, address) && !nameTaken(book, name),
    );
    await this.#nameStrangers(
      [
        ...Object.keys(strangers),
        ...history.map(({ other }) => other),
        ...crates.map(({ from }) => from),
      ],
      Object.fromEntries(kept),
    );
  }

  async suggestName(address: string, alsoTaken: readonly string[] = []): Promise<string> {
    if (!this.#names) throw new Error('locked');
    return this.#names.suggest(address, (name) => {
      const book = this.view.book;
      return (
        Boolean(book && nameTaken(book, name)) || alsoTaken.some((other) => sameName(other, name))
      );
    });
  }

  /** Saves someone, with a made-up name unless the user typed one. */
  async savePerson(address: string, typedName?: string): Promise<void> {
    const typed = typedName === undefined ? null : tidyName(typedName);
    if (typedName !== undefined && !typed) throw new Error('bad name');
    const name = typed ?? (this.nameOf(address) || (await this.suggestName(address)));
    await this.update((book) => {
      const old = findPerson(book, address);
      return putPerson(book, {
        address,
        name,
        typed: Boolean(typed) || Boolean(old?.typed && old.name === name),
        checked: old?.checked ?? false,
      });
    });
  }

  async markChecked(address: string): Promise<void> {
    await this.savePerson(address);
    await this.update((book) => putPerson(book, { ...findPerson(book, address)!, checked: true }));
  }

  // Names file

  /** Hands every name to `put` as a locked file, and remembers it if `put` says it worked. */
  async saveCopy(put: (text: string) => Promise<boolean>): Promise<boolean> {
    const book = this.view.book!;
    if (!(await put(await packNotes(book)))) return false;
    const same = (now: Book) => now.people === book.people && now.tokens === book.tokens;
    // The file matters more than remembering that it was made.
    await this.update((now) => ({
      ...now,
      hasCopy: true,
      ...(same(now) && { newNames: 0 }),
    })).catch(() => undefined);
    return true;
  }

  /** Writes new names into the user's own file, where the browser allows that. */
  #freshenCopy(): void {
    this.#copying = this.#copying.then(async () => {
      if (this.view.book?.hasCopy) await this.saveCopy((text) => this.tools.copy.write(text));
    });
    this.#copying = this.#copying.catch(() => undefined);
  }

  async loadNames(text: string): Promise<void> {
    const notes = await readNotes(this.view.book!, text);
    await this.update((book) => withNotes(book, notes));
  }

  // Tokens

  /** Gives every token that has no name yet some spare goods, so no two ever look the same. */
  async #dressTokens(assets: readonly Asset[]): Promise<void> {
    const [names, round] = [this.#names, this.#round];
    const bare = [...new Set(assets.filter((asset) => !knownFor(asset)).map(assetId))]
      .filter((id) => !this.view.book?.tokens?.some((token) => token.id === id))
      .sort();
    if (!names || bare.length === 0) return;
    const starts = await Promise.all(bare.map((id) => names.goodsStart(id)));
    if (round !== this.#round) return;
    await this.update((book) =>
      bare.reduce(
        (next, id, i) =>
          next.tokens?.some((token) => token.id === id)
            ? next
            : putDress(next, { id, slot: freeSlot(next, id, starts[i]!), name: null }),
        book,
      ),
    ).catch((error: unknown) => {
      if (round === this.#round) throw error;
    });
  }

  /** The book with this token renamed, or a reason why that can't be. Saves nothing. */
  #renamed(book: Book, asset: Asset, name: TokenName): Book {
    const id = assetId(asset);
    const dress = { id, slot: null as number | null, name: null as string | null };
    if (name !== 'usual' && 'slot' in name) dress.slot = name.slot;
    if (name !== 'usual' && 'typed' in name) {
      const tidy = tidyGoodsName(name.typed, asset.code);
      if (!tidy.ok) throw new CannotPay(tidy.problem);
      dress.name = tidy.name;
    }
    try {
      return putDress(book, dress);
    } catch {
      throw new CannotPay('goodsNameTaken');
    }
  }

  async nameToken(asset: Asset, name: TokenName): Promise<void> {
    await this.update((book) => ({
      ...this.#renamed(book, asset, name),
      newNames: newNames(book) + 1,
    }));
  }

  /** What the public record says about a token. Null when its issuer does not exist. */
  lookUp(asset: Asset & { issuer: string }): Promise<TokenFacts | null> {
    return this.tools.horizon.token(asset);
  }

  /** The user compared the real details. Only counts while they are on show. */
  markCompared(asset: Asset): void {
    if (Date.now() >= this.view.realUntil) throw new Error('nothing was shown');
    this.#compared.add(assetId(asset));
  }

  // Money

  async refresh(): Promise<void> {
    const { book } = this.view;
    if (!book) return;
    const round = this.#round;
    try {
      const { horizon, poolId } = this.tools;
      const [account, history, crates] = await Promise.all([
        horizon.account(book.mainAddress),
        horizon.history(book.mainAddress, poolId),
        horizon.crates(book.mainAddress),
      ]);
      if (round !== this.#round) return;
      await this.#nameStrangers([
        ...history.map((entry) => entry.other),
        ...crates.flatMap(({ from, to }) => [from, to]),
      ]);
      if (round !== this.#round) return;
      await this.#dressTokens([
        ...(account?.holdings ?? []).map(({ asset }) => asset),
        ...history.flatMap(({ asset }) => asset ?? []),
      ]);
      if (round !== this.#round) return;
      this.#set({ account, history, crates, readAt: Date.now(), offline: false });
    } catch (error) {
      if (!(error instanceof Unreachable)) throw error;
      if (round === this.#round) this.#set({ offline: true });
    }
  }

  async fund(): Promise<void> {
    await this.tools.horizon.askFaucet(this.view.book!.mainAddress);
    await this.refresh();
  }

  /** Reads both accounts fresh and says whether a payment can work. Signs nothing. */
  async plan(
    toAddress: string,
    asset: Asset,
    amount: Stroops,
    memo: string,
  ): Promise<{ plan: PaymentPlan; problem: PaymentProblem | null }> {
    const { horizon } = this.tools;
    const [from, to, fee] = await Promise.all([
      horizon.account(this.view.book!.mainAddress),
      horizon.account(toAddress),
      horizon.fee(),
    ]);
    if (!from) throw new CannotPay('noHolding');
    const plan = { from, to, toAddress, asset, amount, fee, memo };
    return { plan, problem: paymentProblem(plan) };
  }

  /** Pays from the main wallet. `agreed` is exactly what the user confirmed on screen. */
  async pay(
    how: How,
    agreed: { toAddress: string; asset: Asset; amount: Stroops; memo: string },
  ): Promise<Settled> {
    if (this.view.book?.outbox) throw new CannotPay('busy');
    if (!findPerson(this.view.book!, agreed.toAddress)?.checked) throw new Error('not checked');
    const { plan, problem } = await this.plan(
      agreed.toAddress,
      agreed.asset,
      agreed.amount,
      agreed.memo,
    );
    if (problem) throw new CannotPay(problem);
    const { time } = await this.tools.horizon.now();
    return this.#signAndSend(how, buildPayment(plan, time), {
      toAddress: agreed.toAddress,
      asset: assetId(agreed.asset),
      amount: toDecimal(agreed.amount),
      kind: 'payment',
    });
  }

  // Crates

  /** Like `plan`, for a crate. The receiver may still have to make room for this token. */
  async planCrate(
    toAddress: string,
    asset: Asset,
    amount: Stroops,
  ): Promise<{ plan: PaymentPlan; problem: CrateProblem | null; needsRoom: boolean }> {
    const { plan } = await this.plan(toAddress, asset, amount, '');
    const needsRoom =
      asset.issuer !== null &&
      asset.issuer !== toAddress &&
      !(plan.to && holdingOf(plan.to, asset));
    return { plan, problem: crateProblem(plan), needsRoom };
  }

  async sendCrate(
    how: How,
    agreed: { toAddress: string; asset: Asset; amount: Stroops },
  ): Promise<Settled> {
    if (this.view.book?.outbox) throw new CannotPay('busy');
    const { toAddress, asset, amount } = agreed;
    if (!findPerson(this.view.book!, toAddress)?.checked) throw new Error('not checked');
    const { plan, problem } = await this.planCrate(toAddress, asset, amount);
    if (problem) throw new CannotPay(problem);
    const { time } = await this.tools.horizon.now();
    return this.#signAndSend(how, buildCrate(plan, time), {
      toAddress,
      asset: assetId(asset),
      amount: toDecimal(amount),
      kind: 'crate',
    });
  }

  /** Gives the goods in a crate a name, once the user wants to see them. */
  dressCrate(crate: Crate): Promise<void> {
    return this.#dressTokens([crate.asset]);
  }

  /** Takes what is in a crate, or takes the user's own crate back. `shown` is what they saw. */
  async openCrate(how: How, shown: Crate): Promise<Settled> {
    if (this.view.book?.outbox) throw new CannotPay('busy');
    const { horizon } = this.tools;
    const me = this.view.book!.mainAddress;
    const [from, crate, fee, { time }] = await Promise.all([
      horizon.account(me),
      horizon.crate(shown.id, me),
      horizon.fee(),
      horizon.now(),
    ]);
    if (!from) throw new CannotPay('noFeeMoney');
    if (!crate || !canOpen(crate.rule, time)) throw new CannotPay('crateGone');
    if (!sameAsset(crate.asset, shown.asset) || crate.amount !== shown.amount)
      throw new Error('crate changed');
    const problem = openProblem(from, crate, fee);
    if (problem) throw new CannotPay(problem);
    return this.#signAndSend(how, buildOpen(from, crate, fee, time), {
      toAddress: '',
      asset: assetId(crate.asset),
      amount: toDecimal(crate.amount),
      kind: 'open',
    });
  }

  /** Adds a token. One the app does not know has to be compared by the user first. */
  async addShelf(how: How, asset: Asset, name?: TokenName): Promise<Settled> {
    if (!knownFor(asset) && !this.#compared.has(assetId(asset))) throw new Error('not checked');
    // A name that can't be used is found before anything is sent.
    if (name) this.#renamed(this.view.book!, asset, name);
    const settled = await this.#changeShelf(how, asset, 'add');
    if (name && (settled.state === 'done' || settled.state === 'waiting'))
      await this.nameToken(asset, name);
    return settled;
  }

  /** Stops holding a token whose balance is zero. Its name stays, for the history. */
  removeShelf(how: How, asset: Asset): Promise<Settled> {
    return this.#changeShelf(how, asset, 'remove');
  }

  async #changeShelf(how: How, asset: Asset, want: 'add' | 'remove'): Promise<Settled> {
    if (this.view.book?.outbox) throw new CannotPay('busy');
    const { horizon } = this.tools;
    const [from, fee, { time }] = await Promise.all([
      horizon.account(this.view.book!.mainAddress),
      horizon.fee(),
      horizon.now(),
    ]);
    if (!from) throw new CannotPay('noFeeMoney');
    const problem = shelfProblem(from, asset, want, fee);
    if (problem) throw new CannotPay(problem);
    return this.#signAndSend(how, buildShelf(from, asset, want, fee, time), {
      toAddress: '',
      asset: assetId(asset),
      amount: '0',
      kind: 'shelf',
    });
  }

  /** Opens the main key for one signature. Also used when filling the pocket. */
  signWithMain<T>(how: How, use: (key: Keypair) => Promise<T> | T): Promise<T> {
    return this.#ask(how, (vault, unlock) =>
      withPhrase(vault, unlock, async (phrase) => {
        const seed = phraseToSeed(phrase);
        const raw = accountSeed(seed, 0);
        wipe(seed);
        try {
          const key = Keypair.fromRawEd25519Seed(raw);
          if (key.publicKey() !== this.view.book?.mainAddress) throw new Error('wrong key');
          return await use(key);
        } finally {
          wipe(raw);
        }
      }),
    );
  }

  async #signAndSend(
    how: How,
    tx: ReturnType<typeof buildPayment>,
    about: Pick<Outgoing, 'toAddress' | 'asset' | 'amount' | 'kind'>,
  ): Promise<Settled> {
    await this.signWithMain(how, (key) => tx.sign(key));
    return this.sendSigned(outgoing(tx, about));
  }

  /** Remembers a signed transaction, so a crash can't lose it or repeat it. */
  async keepSigned(outbox: Outgoing): Promise<void> {
    await this.update((book) => ({ ...book, outbox }));
  }

  /** Sends a signed transaction and stays with it until the ledger has an answer. */
  async sendSigned(item: Outgoing): Promise<Settled> {
    const { horizon } = this.tools;
    const save = (outbox: Outgoing) => this.keepSigned(outbox);
    return this.finish(await deliver(item, { horizon, save, wait: pause }));
  }

  /** After a restart: finds out what happened to a payment that was under way. */
  async resume(): Promise<Settled | null> {
    const item = this.view.book?.outbox;
    if (!item) return null;
    return this.finish(await follow(item, { horizon: this.tools.horizon, wait: pause }));
  }

  /** Clears what was under way, once it is known how it went. */
  async finish(result: Settled): Promise<Settled> {
    if (result.state !== 'waiting' && this.view.book)
      await this.update((book) => ({ ...book, outbox: null }));
    void this.refresh();
    return result;
  }
}
