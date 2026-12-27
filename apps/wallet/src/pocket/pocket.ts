import { Keypair } from '@stellar/stellar-sdk/base';
import type * as Library from 'stellar-private-payments';
import type { ProblemKey } from '@kahmo/disguise';
import { fromBase64, toBase64, utf8, wipe } from '../lib/bytes.ts';
import { report } from '../lib/debug.ts';
import { ONE, type Stroops } from '../lib/money.ts';
import { findPerson, putEntry, type PocketEntry } from '../state/book.ts';
import type { How, Wallet } from '../state/wallet.ts';
import type { Horizon } from '../stellar/horizon.ts';
import { NETWORK } from '../stellar/network.ts';
import circuits from './circuits.json' with { type: 'json' };
import deployment from './deployment.json' with { type: 'json' };
import { checkMessage, checkTransaction, type Allowed } from './guard.ts';

const CONFIG = deployment as Library.ContractConfigInput;
const POOL = deployment.pools[0]!;
export const POOL_ID = POOL.poolContractId;
const REGISTRY = deployment.public_key_registry;

export type Step = 'getReady' | 'catchUp' | 'prove' | 'sign' | 'submit';

export interface PocketView {
  phase: 'closed' | 'opening' | 'setup' | 'ready' | 'broken';
  /** What is being done right now. Null when idle. */
  step: Step | null;
  balance: Stroops | null;
  /** The most one private payment can carry. */
  most: Stroops;
  fee: Stroops;
  readAt: number | null;
  /** Why it could not open. Null unless the phase is broken. */
  why: ProblemKey | null;
}

const CLOSED: PocketView = {
  phase: 'closed',
  step: null,
  balance: null,
  most: 0n,
  fee: ONE / 10n,
  readAt: null,
  why: null,
};

export class PocketProblem extends Error {
  constructor(readonly problem: ProblemKey) {
    super(problem);
    this.name = 'PocketProblem';
  }
}

const REFUSALS: Record<string, ProblemKey> = {
  DEPOSITS_PAUSED: 'pocketPaused',
  DEPOSIT_BELOW_MINIMUM: 'pocketLimit',
  DEPOSIT_ABOVE_MAXIMUM: 'pocketLimit',
  NO_COMBINATION: 'pocketSplit',
  NO_SPENDABLE_NOTES: 'notEnough',
  INSUFFICIENT_BALANCE: 'notEnough',
  WITHDRAWAL_TO_CONTRACT: 'addressContract',
};

const STAGES: Record<string, Step> = {
  prove: 'prove',
  simulate: 'prove',
  sign: 'sign',
  submit: 'submit',
};

const hex = (bytes: Uint8Array) =>
  Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');

/** Signs for one task and refuses everything else, however the library asks. */
export function createSigner(
  key: Keypair,
  allowed: Allowed | null,
  times: number,
  beforeSend: (sent: PocketEntry['sent'][number]) => Promise<void>,
): Library.WalletSigner {
  let left = times;
  return {
    getPublicKey: () => Promise.resolve(key.publicKey()),
    async signMessage(message) {
      checkMessage(message, REGISTRY, key.publicKey());
      const digest = await crypto.subtle.digest(
        'SHA-256',
        utf8(`Stellar Signed Message:\n${message}`),
      );
      const signedMessage = toBase64(key.sign(new Uint8Array(digest)));
      return { signedMessage, signerAddress: key.publicKey() };
    },
    async signTransaction(xdr) {
      if (!allowed || left <= 0) throw new Error('nothing was asked for');
      const tx = checkTransaction(xdr, allowed);
      left--;
      tx.sign(key);
      await beforeSend({ hash: hex(tx.hash()), sequence: tx.sequence, source: tx.source });
      return { signedTxXdr: tx.toXDR(), signerAddress: key.publicKey() };
    },
    signAuthEntry: () => Promise.reject(new Error('never signs for a contract')),
  };
}

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * The library gives its own database only a second or two to answer. While it is still taking
 * in events, or on a slow phone, that is too short. Asking again is safe as long as `mayRepeat`.
 */
export async function patiently<T>(
  ask: () => Promise<T>,
  mayRepeat: () => boolean = () => true,
  most = 120_000,
  wait = 500,
): Promise<T> {
  const until = Date.now() + most;
  for (;;) {
    try {
      return await ask();
    } catch (error) {
      if (!String(error).includes('timed out after') || !mayRepeat() || Date.now() > until)
        throw error;
      await pause(wait);
    }
  }
}

/** Stellar's servers can be a few seconds apart, so "not there" means little at first. */
const SETTLE = 2 * 60_000;
/**
 * These transactions carry no expiry time. After this long nobody is still passing one on,
 * and the next try uses the same sequence number, so the ledger can only ever take one.
 */
const FORGOTTEN = 10 * 60_000;

/** Works out what became of a movement that was cut off. Null means nobody can say yet. */
export async function outcomeOf(
  entry: PocketEntry,
  horizon: Pick<Horizon, 'outcome' | 'account'>,
  now: number,
): Promise<'done' | 'failed' | null> {
  if (entry.sent.length === 0) return 'failed';
  const age = now - Date.parse(entry.time);
  for (const { hash, sequence, source } of entry.sent) {
    const account = await horizon.account(source);
    const outcome = await horizon.outcome(hash);
    if (outcome === 'failed') return 'failed';
    if (outcome === 'missing') {
      const used = account !== null && BigInt(account.sequence) >= BigInt(sequence);
      return age > (used ? SETTLE : FORGOTTEN) ? 'failed' : null;
    }
  }
  return entry.sent.length >= entry.parts ? 'done' : 'failed';
}

/** The private pocket. Nothing of the library is loaded until `open`. */
export class Pocket {
  view: PocketView = CLOSED;
  #listeners = new Set<() => void>();
  #library: typeof Library | null = null;
  #client: Library.Client | null = null;
  #storage: Library.Storage | null = null;
  #account: Library.Account | null = null;
  #key: Keypair | null = null;
  /** One task at a time. The library is not made for two. */
  #busy: Promise<unknown> = Promise.resolve();
  #round = 0;

  constructor(
    private readonly wallet: Wallet,
    /** Folder of the copied library, such as /spp/0.5.0/. */
    private readonly folder: string,
  ) {}

  subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => void this.#listeners.delete(listener);
  };

  #set(change: Partial<PocketView>): void {
    this.view = { ...this.view, ...change };
    for (const listener of this.#listeners) listener();
  }

  #inOrder<T>(work: () => Promise<T>): Promise<T> {
    const next = this.#busy.then(work, work);
    this.#busy = next.catch(() => undefined);
    return next;
  }

  get #book() {
    const { book } = this.wallet.view;
    if (!book) throw new Error('locked');
    return book;
  }

  open(): Promise<void> {
    return this.#inOrder(async () => {
      if (this.view.phase !== 'closed' && this.view.phase !== 'broken') return;
      const round = ++this.#round;
      this.#set({ ...CLOSED, phase: 'opening', step: 'getReady' });
      try {
        await this.#start();
        if (round !== this.#round) return this.#stop();
        if (!this.#book.pocketReady) await this.#recognise();
        if (this.#book.pocketReady) await this.#catchUp();
        if (round !== this.#round) return this.#stop();
        this.#set({ phase: this.#book.pocketReady ? 'ready' : 'setup', step: null });
        // Unpacks the large proving keys while the person reads. The library stops any proof
        // after 30 seconds, and unpacking would otherwise eat into that.
        this.#keysReady = this.#client!.prepareProvers().catch(() => undefined);
      } catch (error) {
        await this.#stop();
        const why = error instanceof PocketProblem ? error.problem : 'unknown';
        if (round === this.#round) this.#set({ ...CLOSED, phase: 'broken', why });
        throw error;
      }
    });
  }

  /** After restoring from the phrase, the pocket may well be set up already. */
  async #recognise(): Promise<void> {
    // A pocket that was never set up has no account, so new people don't wait for this.
    if (!(await this.wallet.tools.horizon.account(this.#book.pocketAddress))) return;
    this.#set({ step: 'catchUp' });
    await this.#sync();
    if (await patiently(() => this.#account!.isRegistered()))
      await this.wallet.update((book) => ({ ...book, pocketReady: true }));
  }

  async #start(): Promise<void> {
    const url = new URL(`${this.folder}js/index.js`, location.origin).href;
    this.#library ??= (await import(/* @vite-ignore */ url)) as typeof Library;
    const library = this.#library;
    await library.default();
    // The library's own notes can name accounts and amounts. They stay out of the console.
    library.configureTelemetry({ level: 'error', sink: 'ringBuffer', revealSensitive: false });
    addEventListener(library.PANIC_EVENT, this.#onPanic);
    addEventListener(library.TX_PROGRESS_EVENT, this.#onStep);

    this.#storage = await this.#openStorage(library);
    await library.bootnodeRequired(NETWORK.rpc, this.#storage, { contractConfig: CONFIG });
    this.#client = await library.Client.new({
      rpcUrl: NETWORK.rpc,
      storage: this.#storage,
      contractConfig: CONFIG,
      circuitsBaseUrl: new URL(`${this.folder}dist/circuits/`, location.origin).href,
      circuitLock: circuits,
      bootnodeUrl: new URL('/history', location.origin).href,
    });
    this.#key = Keypair.fromRawEd25519Seed(fromBase64(this.#book.pocketSeed));
    this.#account = await this.#session(this.#key, null, 0);
    const account = this.#account;
    await patiently(() => account.derivePrivacyKeys());
  }

  /** The library's storage is only a copy of what the ledger and the pocket key can rebuild. */
  async #openStorage(library: typeof Library): Promise<Library.Storage> {
    const key = fromBase64(this.#book.pocketStoreKey);
    const open = (createNew: boolean) =>
      library.Storage.open({ keyProvider: () => key.slice(), createNew });
    try {
      return await open(false).catch(async () => {
        await clearPocketStorage();
        return open(true);
      });
    } finally {
      wipe(key);
    }
  }

  #keysReady: Promise<void> = Promise.resolve();

  #session(
    signer: Keypair,
    allowed: Allowed | null,
    times: number,
    beforeSend: (sent: PocketEntry['sent'][number]) => Promise<void> = () => Promise.resolve(),
  ): Promise<Library.Account> {
    return this.#client!.account(
      {
        networkPassphrase: NETWORK.passphrase,
        userAddress: this.#book.pocketAddress,
        signerAddress: signer.publicKey(),
      },
      createSigner(signer, allowed, times, beforeSend),
    );
  }

  #onPanic = (): void => {
    this.#round++;
    this.#set({ ...CLOSED, phase: 'broken', why: 'unknown' });
  };

  #onStep = (event: Event): void => {
    const { stage } = (event as CustomEvent<Library.TxProgressDetail>).detail;
    const step = STAGES[stage];
    if (step && this.view.step) this.#set({ step });
  };

  async #stop(): Promise<void> {
    if (this.#library) {
      removeEventListener(this.#library.PANIC_EVENT, this.#onPanic);
      removeEventListener(this.#library.TX_PROGRESS_EVENT, this.#onStep);
    }
    const [client, storage] = [this.#client, this.#storage];
    this.#client = this.#storage = this.#account = this.#key = null;
    client?.dispose();
    await storage?.close().catch(() => undefined);
  }

  /** Called when the wallet locks. */
  close(): Promise<void> {
    this.#round++;
    this.#set(CLOSED);
    return this.#inOrder(() => this.#stop());
  }

  /** One time only: gets fee money and lists the pocket so others can pay it privately. */
  setUp(): Promise<void> {
    return this.#run('getReady', async () => {
      const { horizon } = this.wallet.tools;
      const owner = this.#book.pocketAddress;
      // From the faucet, not from the main wallet, which would link the two in public.
      if (!(await horizon.account(owner))) await horizon.askFaucet(owner);
      this.#set({ step: 'catchUp' });
      await this.#sync();
      await patiently(async () => {
        if (await this.#account!.isRegistered()) return;
        this.#set({ step: 'prove' });
        await this.#keysReady;
        const account = await this.#session(
          this.#key!,
          { act: 'register', registry: REGISTRY, owner },
          1,
        );
        try {
          await account.registerPublicKeys();
        } finally {
          account.free();
        }
      });
      await this.wallet.update((book) => ({ ...book, pocketReady: true }));
      await this.#catchUp();
      this.#set({ phase: 'ready' });
    });
  }

  refresh(): Promise<void> {
    return this.#run('catchUp', () => this.#catchUp());
  }

  async #run<T>(step: Step, work: () => Promise<T>): Promise<T> {
    return this.#inOrder(async () => {
      if (!this.#client || !this.#account) throw new PocketProblem('unknown');
      this.#set({ step });
      try {
        return await work();
      } finally {
        if (this.view.step) this.#set({ step: null });
      }
    });
  }

  #sync(): Promise<unknown> {
    return patiently(() => this.#client!.sync()).catch((error: unknown) => {
      report('pocket sync', error);
      throw new PocketProblem('offline');
    });
  }

  async #pool(account = this.#account!) {
    return account.pool({ poolContract: POOL_ID });
  }

  /** Reads new events, clears up cut-off movements and spots money that came in. */
  async #catchUp(): Promise<void> {
    await this.#sync();
    const pool = await this.#pool();
    try {
      const balance = await patiently(() => pool.balance());
      const fee = await patiently(() => pool.fee());
      const most = balance > 0n ? await patiently(() => pool.maxSpend()).catch(() => 0n) : 0n;
      const { horizon } = this.wallet.tools;
      const settled = new Map<string, 'done' | 'failed'>();
      for (const entry of this.#book.pocketLog.filter(({ state }) => state === 'going')) {
        const outcome = await outcomeOf(entry, horizon, Date.now()).catch(() => null);
        if (outcome) settled.set(entry.id, outcome);
      }
      await this.wallet.update((old) => {
        let book = old;
        for (const entry of old.pocketLog) {
          const state = settled.get(entry.id);
          if (state) book = putEntry(book, { ...entry, state });
        }
        const open = book.pocketLog.some(({ state }) => state === 'going');
        // While something is under way or was cut off, a difference proves nothing.
        if (open || settled.size > 0 || book.pocketExpected === null)
          return { ...book, pocketExpected: open ? null : balance.toString() };
        const extra = balance - BigInt(book.pocketExpected);
        if (extra > 0n)
          book = putEntry(book, {
            id: crypto.randomUUID(),
            kind: 'receivedPrivately',
            other: null,
            amount: extra.toString(),
            time: new Date().toISOString(),
            state: 'done',
            parts: 0,
            sent: [],
          });
        return { ...book, pocketExpected: balance.toString() };
      });
      this.#set({ balance, fee, most, readAt: Date.now() });
    } finally {
      pool.free();
    }
  }

  /** True when this person can be paid privately. Asks our own copy, so nobody learns who. */
  canReceive(address: string): Promise<boolean> {
    return this.#run('catchUp', async () => {
      const find = async () => {
        const found = await patiently(() => this.#client!.recipientLookup(address));
        return { yes: Boolean(found.entry), sure: found.registryFullySynced };
      };
      let found = await find();
      if (!found.yes) {
        await this.#sync();
        found = await find();
      }
      if (!found.yes && !found.sure) throw new PocketProblem('offline');
      return found.yes;
    });
  }

  async fill(how: How, amount: Stroops): Promise<'done' | 'waiting'> {
    const main = await this.wallet.signWithMain(how, (key) => key);
    return this.#move('filled', null, amount, main, (fee) => ({
      act: 'fill',
      pool: POOL_ID,
      token: POOL.tokenContractId,
      signer: main.publicKey(),
      total: amount + fee,
    }));
  }

  /** Paid by the pocket. The main wallet is never part of it. */
  async pay(how: How, to: string, amount: Stroops): Promise<'done' | 'waiting'> {
    await this.wallet.confirm(how);
    if (to === this.#book.pocketAddress) throw new PocketProblem('self');
    if (!findPerson(this.#book, to)?.checked) throw new Error('not checked');
    if (!(await this.canReceive(to))) throw new PocketProblem('notRegistered');
    const signer = this.#book.pocketAddress;
    return this.#move('paidPrivately', to, amount, this.#key!, () => ({
      act: 'pay',
      pool: POOL_ID,
      signer,
    }));
  }

  /**
   * Back to the main wallet. The main wallet signs and pays for this one. If the pocket
   * did, both accounts would stand side by side in one public transaction.
   */
  async takeOut(how: How, amount: Stroops): Promise<'done' | 'waiting'> {
    const main = await this.wallet.signWithMain(how, (key) => key);
    return this.#move('takenOut', null, amount, main, () => ({
      act: 'takeOut',
      pool: POOL_ID,
      signer: main.publicKey(),
      amount,
      to: main.publicKey(),
    }));
  }

  #move(
    kind: 'filled' | 'paidPrivately' | 'takenOut',
    other: string | null,
    amount: Stroops,
    signer: Keypair,
    allow: (fee: Stroops) => Allowed,
  ): Promise<'done' | 'waiting'> {
    return this.#run('prove', async () => {
      if (this.#book.pocketLog.some(({ state }) => state === 'going')) await this.#catchUp();
      if (this.#book.pocketLog.some(({ state }) => state === 'going'))
        throw new PocketProblem('busy');

      const own = await this.#pool();
      let fee: Stroops;
      let parts = 1;
      try {
        fee = await patiently(() => own.fee());
        if (kind !== 'filled') parts = (await patiently(() => own.estimate(amount))).txCount;
      } catch (error) {
        throw this.#explain(error);
      } finally {
        own.free();
      }

      let entry: PocketEntry = {
        id: crypto.randomUUID(),
        kind,
        other,
        amount: amount.toString(),
        time: new Date().toISOString(),
        state: 'going',
        parts,
        sent: [],
      };
      const save = (change: Partial<PocketEntry>) => {
        entry = { ...entry, ...change };
        return this.wallet.update((book) => putEntry(book, entry));
      };
      const account = await this.#session(signer, allow(fee), parts, async (sent) => {
        await save({ sent: [...entry.sent, sent] });
      });
      const pool = await this.#pool(account);
      await this.#keysReady;
      try {
        if (kind === 'filled') await patiently(() => pool.checkDeposit(amount));
        const result = await patiently(
          async () => {
            const answer =
              kind === 'filled'
                ? await pool.deposit(amount)
                : kind === 'paidPrivately'
                  ? await pool.transfer(other!, amount)
                  : await pool.withdraw(amount, signer.publicKey());
            // A proof that ran out of time comes back as an answer, not as an error.
            if (answer.status === 'failed' && answer.message?.includes('timed out after'))
              throw new Error(answer.message);
            return answer;
          },
          // Once something was signed it may be on its way, so it is never made twice.
          () => entry.sent.length === 0,
        );
        if (result.status !== 'ok') report('pocket answer', JSON.stringify(result));
        if (result.status !== 'ok' && entry.sent.length === 0)
          throw new PocketProblem('pocketFailed');
        const outcome = result.status === 'ok' ? 'done' : await this.#ask(entry);
        if (outcome) await save({ state: outcome });
        await this.#settle(outcome === 'done');
        if (outcome === 'failed') throw new PocketProblem('pocketFailed');
        return outcome ?? 'waiting';
      } catch (error) {
        if (error instanceof PocketProblem) throw error;
        // Nothing was signed, so nothing can have left.
        if (entry.sent.length === 0) throw this.#explain(error);
        const outcome = await this.#ask(entry);
        if (outcome) await save({ state: outcome });
        await this.#settle(outcome === 'done');
        if (outcome === 'failed') throw new PocketProblem('pocketFailed');
        return outcome ?? 'waiting';
      } finally {
        pool.free();
        account.free();
      }
    });
  }

  #ask(entry: PocketEntry): Promise<'done' | 'failed' | null> {
    return outcomeOf(entry, this.wallet.tools.horizon, Date.now()).catch(() => null);
  }

  /** After our own movement the new balance is simply what it is, not something that came in. */
  async #settle(moved: boolean): Promise<void> {
    this.#set({ step: 'catchUp' });
    if (moved) await this.wallet.update((book) => ({ ...book, pocketExpected: null }));
    await this.#catchUp().catch(() => undefined);
    void this.wallet.refresh();
  }

  #explain(error: unknown): PocketProblem {
    report('pocket', error);
    const code = typeof error === 'object' && error !== null && 'code' in error ? error.code : null;
    return new PocketProblem((typeof code === 'string' && REFUSALS[code]) || 'pocketFailed');
  }
}

/** Removes the library's encrypted files. They can always be built again. */
export async function clearPocketStorage(): Promise<void> {
  const root = await navigator.storage.getDirectory();
  const names: string[] = [];
  for await (const name of root.keys()) names.push(name);
  for (const name of names) await root.removeEntry(name, { recursive: true });
}
