import { findLeaks, tidyName, type ProblemKey } from '@kahmo/disguise';
import type { Keypair } from '@stellar/stellar-sdk/base';
import { toDecimal, type Stroops } from '../lib/money.ts';
import { findPerson, type Book } from '../state/book.ts';
import { CannotPay, type How, type Wallet } from '../state/wallet.ts';
import { assetId, XLM } from '../stellar/network.ts';
import { outgoing, type Settled } from '../stellar/outbox.ts';
import { holdingOf, spendable } from '../stellar/payment.ts';
import { USDC } from './contracts.ts';
import {
  checkSaving,
  mostFee,
  SMALLEST_DEPOSIT,
  type AllowedSaving,
  type RuleSettings,
} from './guard.ts';
import type { Kit, Sign } from './kit.ts';

/** An amount somebody is putting aside until a day. */
export interface Goal {
  id: bigint;
  target: Stroops;
  saved: Stroops;
  /** The day it is for, in milliseconds. */
  by: number;
  /** Nothing comes out before it is full or its day has come. */
  shut: boolean;
}

/** What is put aside with each payment, and the pile it goes into. */
export interface Rule extends RuleSettings {
  pile: Stroops;
  /** When the pile can be opened next, or is open now. In milliseconds. */
  opens: { from: number; to: number };
}

export interface SavingsView {
  /** Null until they were read. */
  goals: readonly Goal[] | null;
  rule: Rule | null;
  readAt: number | null;
  offline: boolean;
}

const EMPTY: SavingsView = { goals: null, rule: null, readAt: null, offline: false };

export class SavingsProblem extends Error {
  constructor(readonly problem: ProblemKey) {
    super(problem);
    this.name = 'SavingsProblem';
  }
}

/** The contracts' own names for what went wrong. */
const REFUSALS: Record<string, ProblemKey> = {
  ExceedsTarget: 'savingTooMuch',
  TargetReached: 'savingTooMuch',
  DeadlinePassed: 'savingTooLate',
  Locked: 'savingShut',
  GoalNotFound: 'savingGone',
  EnrollmentNotFound: 'savingGone',
  DestinationUnavailable: 'savingGone',
  TooManyGoals: 'savingMany',
  InvalidDeadline: 'savingTooSoon',
  CadenceTooShort: 'savingTooSoon',
  NoPeriodBeforeDeadline: 'savingTooSoon',
  OutsideWindow: 'savingNotToday',
  BalanceNotZero: 'savingNotEmpty',
  ExceedsBalance: 'notEnough',
  PaymentShortfall: 'notEnough',
  // From the token itself.
  Balance: 'notEnough',
  BalanceDeauthorized: 'frozen',
  TrustlineMissing: 'noHolding',
};

const text = (from: unknown, key: string): string => {
  const value =
    typeof from === 'object' && from !== null ? (from as Record<string, unknown>)[key] : '';
  return typeof value === 'string' ? value : '';
};

/** The library wraps whatever stopped the signature, such as a wrong PIN. This takes it out. */
function unwrapped(error: unknown): unknown {
  if (text(error, 'code') === 'SIGNER_REFUSED') return (error as Error).cause ?? error;
  if (text(error, 'code') === 'NETWORK') return new SavingsProblem('offline');
  const problem = REFUSALS[text(error, 'errorName')];
  return problem ? new SavingsProblem(problem) : error;
}

/** How long someone waits to see what the ledger has after a change, in milliseconds. */
const LONGEST_READ = 8000;

const DAY = 86_400;
/** The contract wants a full day between now and the goal. This leaves room for a slow signature. */
const MARGIN = 15 * 60;

/** The end of a day somebody picked, where they are. */
export const endOfDay = (day: string): number => new Date(`${day}T23:59:59`).getTime();

/** Whether a goal for this moment can still be started. */
export const farEnough = (by: number, now = Date.now()): boolean =>
  by / 1000 - now / 1000 >= DAY + MARGIN;

/** Whether what is in a goal can come out now. The contract has the last word. */
export const canTake = ({ shut, saved, target, by }: Goal, now = Date.now()): boolean =>
  !shut || saved >= target || now > by;

/** A number for each goal without a name. It comes from the goal, so it is the same everywhere. */
export function goalNumbers(goals: readonly Pick<Goal, 'id'>[]): Map<bigint, number> {
  const numbers = new Map<bigint, number>();
  const used = new Set<number>();
  for (const { id } of [...goals].sort((a, b) => (a.id < b.id ? -1 : 1))) {
    let number = Number(id % 90n) + 10;
    while (used.has(number)) number = number === 99 ? 10 : number + 1;
    used.add(number);
    numbers.set(id, number);
  }
  return numbers;
}

export const typedGoalName = (book: Book, id: bigint): string | undefined =>
  book.goalNames?.find((goal) => goal.id === String(id))?.name;

/** Money put aside with Loktin's contracts. Nothing of the library is loaded until it is needed. */
export class Savings {
  view: SavingsView = EMPTY;
  #listeners = new Set<() => void>();
  #kit: { address: string; kit: Kit } | null = null;
  /** Answers the library's one request for a signature. Null when nothing was asked for. */
  #sign: Sign | null = null;
  /** Goes up on every lock, so late answers can't leak into the next person's screen. */
  #round = 0;
  #reading: Promise<void> | null = null;

  constructor(
    private readonly wallet: Wallet,
    private readonly load: () => Promise<{ openKit: (address: string, sign: Sign) => Kit }> = () =>
      import('./kit.ts'),
  ) {
    wallet.subscribe(() => {
      if (!wallet.view.book && this.view !== EMPTY) this.close();
    });
  }

  subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => void this.#listeners.delete(listener);
  };

  #set(change: Partial<SavingsView>): void {
    this.view = { ...this.view, ...change };
    for (const listener of this.#listeners) listener();
  }

  get #book(): Book {
    const { book } = this.wallet.view;
    if (!book) throw new Error('locked');
    return book;
  }

  /** Forgets everything once the app locks. */
  close(): void {
    this.#round++;
    this.#kit = null;
    this.#sign = null;
    this.#reading = null;
    this.view = EMPTY;
    for (const listener of this.#listeners) listener();
  }

  async #open(): Promise<Kit> {
    const address = this.#book.mainAddress;
    if (this.#kit?.address === address) return this.#kit.kit;
    const { openKit } = await this.load().catch(() => {
      throw new SavingsProblem('offline');
    });
    const kit = openKit(address, (xdr) =>
      this.#sign ? this.#sign(xdr) : Promise.reject(new Error('nothing was asked for')),
    );
    this.#kit = { address, kit };
    return kit;
  }

  /** Reads what is put aside from the ledger. Many askers at once share one answer. */
  refresh(): Promise<void> {
    const reading = (this.#reading ??= this.#read().finally(() => {
      if (this.#reading === reading) this.#reading = null;
    }));
    return reading;
  }

  async #read(): Promise<void> {
    const round = this.#round;
    try {
      const { goals, rule } = await this.#open();
      const [open, enrolled] = await Promise.all([
        goals.userGoals(),
        rule.enrollment().catch((error: unknown) => {
          if (text(error, 'errorName') === 'EnrollmentNotFound') return null;
          throw error;
        }),
      ]);
      const window = enrolled && (await rule.nextWindow());
      if (round !== this.#round || !this.wallet.view.book) return;
      const next: SavingsView = {
        goals: open
          .map((goal) => ({
            id: goal.id,
            target: goal.target,
            saved: goal.principal,
            by: goal.deadline.getTime(),
            shut: goal.rule.kind === 'lock',
          }))
          .sort((a, b) => a.by - b.by || (a.id < b.id ? -1 : 1)),
        rule: enrolled && {
          percentBps: enrolled.skim.percentBps ?? null,
          roundUp: enrolled.skim.roundUpUnit ?? null,
          goalId: enrolled.destination.kind === 'goal' ? enrolled.destination.goalId : null,
          // A changed day only counts from next month. The page shows what was asked for.
          day: enrolled.pendingDay?.day ?? enrolled.withdrawalDay,
          pile: enrolled.principal,
          opens: { from: window!.start.getTime(), to: window!.end.getTime() },
        },
        readAt: Date.now(),
        offline: false,
      };
      this.#set(next);
      const saves = next.goals!.length > 0 || next.rule !== null;
      if (this.#book.saves !== saves) await this.wallet.update((book) => ({ ...book, saves }));
    } catch (error) {
      if (round !== this.#round) return;
      this.#set({ offline: true });
      const reason = unwrapped(error);
      if (!(reason instanceof SavingsProblem && reason.problem === 'offline')) throw reason;
    }
  }

  /** Checks what can be known before anything is built, on a fresh copy of the account. */
  async #ready(usdc: Stroops, act: AllowedSaving['act']): Promise<void> {
    if (this.#book.outbox) throw new CannotPay('busy');
    const account = await this.wallet.tools.horizon.account(this.#book.mainAddress);
    if (!account || spendable(account, XLM, 0n) < mostFee(act)) throw new CannotPay('noFeeMoney');
    const holding = holdingOf(account, USDC);
    if (!holding) throw new CannotPay('noHolding');
    if (!holding.authorized) throw new CannotPay('frozen');
    if (usdc > spendable(account, USDC, 0n)) throw new CannotPay('notEnough');
  }

  /**
   * Lets the library build and send one transaction. It is checked against `allowed`, signed and
   * saved in between, so a crash or a lost answer is settled the same way as any payment.
   * `how` is a key when it is already open for a payment that this belongs to.
   */
  async #do<T>(
    how: How | Keypair,
    allowed: AllowedSaving,
    amount: Stroops,
    ask: (kit: Kit) => Promise<{ result: T }>,
  ): Promise<{ settled: Settled; result?: T }> {
    const { wallet } = this;
    let signed = false;
    try {
      const kit = await this.#open();
      this.#sign = async (xdr) => {
        // One request, one signature.
        this.#sign = null;
        const tx = checkSaving(xdr, allowed);
        if ('publicKey' in how) tx.sign(how);
        else await wallet.signWithMain(how, (key) => tx.sign(key));
        const toAddress = allowed.act === 'payAndSave' ? allowed.to : '';
        const about = { toAddress, asset: assetId(USDC), amount: toDecimal(amount) };
        await wallet.keepSigned(outgoing(tx, { ...about, kind: 'savings' }));
        signed = true;
        return { signedTxXdr: tx.toXDR(), signerAddress: allowed.me };
      };
      const { result } = await ask(kit);
      return { settled: await wallet.finish({ state: 'done' }), result };
    } catch (error) {
      if (!signed) throw unwrapped(error);
      if (text(error, 'code') === 'TRANSACTION_FAILED')
        return {
          settled: await wallet.finish({ state: 'failed', code: text(error, 'resultCode') }),
        };
      // Nobody knows yet. The ledger decides, never a guess.
      return { settled: (await wallet.resume()) ?? { state: 'waiting' } };
    } finally {
      this.#sign = null;
      const read = this.refresh().catch(() => undefined);
      // Whoever asked on the savings page hears "done" once the page shows what the ledger has
      // now, so nobody does it twice. A payment does not wait for this, and nobody waits long.
      if (signed && allowed.act !== 'payAndSave' && allowed.act !== 'saveFor')
        await Promise.race([read, new Promise((go) => setTimeout(go, LONGEST_READ))]);
    }
  }

  get #me(): string {
    return this.#book.mainAddress;
  }

  /** The tidy form of a name for a goal, or a reason why it can't be used. */
  static tidy(name: string): string | null {
    if (!name.trim()) return null;
    const tidy = tidyName(name);
    if (!tidy) throw new SavingsProblem('nameBad');
    if (findLeaks(tidy).length > 0) throw new SavingsProblem('goodsNameTells');
    return tidy;
  }

  async startGoal(
    how: How,
    wish: { name: string; target: Stroops; by: number; shut: boolean },
  ): Promise<Settled> {
    const name = Savings.tidy(wish.name);
    if (!farEnough(wish.by)) throw new SavingsProblem('savingTooSoon');
    await this.#ready(0n, 'newGoal');
    const deadline = Math.floor(wish.by / 1000);
    // Deposits are made by hand. The schedule the contract asks for has one date, near the end.
    const cadence = deadline - Math.floor(Date.now() / 1000) - MARGIN;
    const { target, shut } = wish;
    const { settled, result } = await this.#do(
      how,
      { act: 'newGoal', me: this.#me, target, deadline, cadence, shut },
      0n,
      ({ goals }) =>
        goals.createGoal({
          target,
          deadline: new Date(deadline * 1000),
          cadenceSeconds: cadence,
          depositSize: SMALLEST_DEPOSIT,
          rule: shut ? { kind: 'lock' } : { kind: 'penalty', bps: 0 },
          allowance: 'none',
        }),
    );
    if (name && result !== undefined)
      await this.wallet.update((book) => ({
        ...book,
        goalNames: [...(book.goalNames ?? []), { id: String(result), name }],
      }));
    return settled;
  }

  async addTo(how: How, { id, target, saved, by }: Goal, amount: Stroops): Promise<Settled> {
    if (amount > target - saved) throw new SavingsProblem('savingTooMuch');
    if (Date.now() > by) throw new SavingsProblem('savingTooLate');
    await this.#ready(amount, 'addTo');
    const allowed: AllowedSaving = { act: 'addTo', me: this.#me, goalId: id, amount };
    return (await this.#do(how, allowed, amount, ({ goals }) => goals.deposit(id, amount))).settled;
  }

  /** What would come back from a goal right now, after any fee the contract takes. */
  async wouldGet({ id }: Goal): Promise<Stroops> {
    try {
      return (await (await this.#open()).goals.previewWithdraw(id)).toUser;
    } catch (error) {
      throw unwrapped(error);
    }
  }

  /** Takes everything out of a goal, which also ends it. */
  async takeBack(how: How, goal: Goal): Promise<Settled> {
    if (!canTake(goal)) throw new SavingsProblem('savingShut');
    await this.#ready(0n, 'takeBack');
    const allowed: AllowedSaving = { act: 'takeBack', me: this.#me, goalId: goal.id };
    const { settled } = await this.#do(how, allowed, goal.saved, ({ goals }) =>
      goals.withdraw(goal.id),
    );
    if (settled.state === 'done')
      await this.wallet.update((book) => ({
        ...book,
        goalNames: (book.goalNames ?? []).filter(({ id }) => id !== String(goal.id)),
      }));
    return settled;
  }

  /** Starts putting something aside with each payment, or changes how much. */
  async setRule(how: How, rule: RuleSettings): Promise<Settled> {
    const first = this.view.rule === null;
    await this.#ready(0n, first ? 'startRule' : 'changeRule');
    const input = {
      skim: { percentBps: rule.percentBps ?? undefined, roundUpUnit: rule.roundUp ?? undefined },
      destination:
        rule.goalId === null
          ? { kind: 'balance' as const }
          : { kind: 'goal' as const, goalId: rule.goalId },
      withdrawalDay: rule.day,
    };
    const act = first ? 'startRule' : 'changeRule';
    const done = await this.#do(how, { act, me: this.#me, rule }, 0n, (kit) =>
      first ? kit.rule.enroll(input) : kit.rule.updateSettings(input),
    );
    return done.settled;
  }

  /** Stops putting anything aside. Only works once the pile is empty. */
  async endRule(how: How): Promise<Settled> {
    if (this.view.rule?.pile) throw new SavingsProblem('savingNotEmpty');
    await this.#ready(0n, 'endRule');
    const allowed: AllowedSaving = { act: 'endRule', me: this.#me };
    return (await this.#do(how, allowed, 0n, ({ rule }) => rule.close())).settled;
  }

  async openPile(how: How, amount: Stroops): Promise<Settled> {
    if (amount > (this.view.rule?.pile ?? 0n)) throw new SavingsProblem('notEnough');
    await this.#ready(0n, 'openPile');
    const allowed: AllowedSaving = { act: 'openPile', me: this.#me, amount };
    return (await this.#do(how, allowed, amount, ({ rule }) => rule.withdraw(amount))).settled;
  }

  /** How much a payment would put aside, with what is left after it and its `shipping`. */
  async aside(amount: Stroops, shipping: Stroops = 0n): Promise<Stroops> {
    try {
      const { capped } = await (await this.#open()).rule.previewSkim(amount);
      const { account } = this.wallet.view;
      const left = (account ? spendable(account, USDC, 0n) : 0n) - amount - shipping;
      return left <= 0n ? 0n : capped < left ? capped : left;
    } catch (error) {
      throw unwrapped(error);
    }
  }

  /** Pays someone and puts something aside in the same transaction. Both happen, or neither. */
  async payAndSave(
    how: How,
    agreed: { toAddress: string; amount: Stroops; aside: Stroops },
  ): Promise<Settled> {
    const { toAddress, amount, aside } = agreed;
    if (!findPerson(this.#book, toAddress)?.checked) throw new Error('not checked');
    const { problem } = await this.wallet.plan(toAddress, USDC, amount, '');
    if (problem) throw new CannotPay(problem);
    await this.#ready(amount, 'payAndSave');
    const allowed: AllowedSaving = {
      act: 'payAndSave',
      me: this.#me,
      to: toAddress,
      amount,
      most: aside,
    };
    return (await this.#do(how, allowed, amount, ({ rule }) => rule.payAndSave(toAddress, amount)))
      .settled;
  }
  /**
   * Puts something aside for a payment that already went out another way. The payment stands
   * whatever happens here, so this never throws. It only says how it went. It is tried again
   * only when it is certain that nothing was put aside, because the library may not have heard
   * of the payment yet.
   */
  async saveFor(
    key: Keypair,
    { amount, aside }: { amount: Stroops; aside: Stroops },
  ): Promise<'done' | 'missed' | 'waiting'> {
    for (const wait of [2000, 4000, 0]) {
      try {
        await this.#ready(0n, 'saveFor');
        const allowed: AllowedSaving = { act: 'saveFor', me: this.#me, amount, most: aside };
        const { settled } = await this.#do(key, allowed, aside, ({ rule }) =>
          rule.saveForSpend(amount),
        );
        if (settled.state === 'done' || settled.state === 'waiting') return settled.state;
      } catch {
        if (this.wallet.view.book?.outbox) return 'waiting';
        // Locked meanwhile.
        if (!this.wallet.view.book) return 'missed';
      }
      await new Promise((go) => setTimeout(go, wait));
    }
    return 'missed';
  }
}
