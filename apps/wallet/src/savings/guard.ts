import type { Transaction } from '@stellar/stellar-sdk/base';
import { ONE, type Stroops } from '../lib/money.ts';
import { field, need, openCall } from '../stellar/contractCall.ts';
import { GOALS, INTEGRATOR, INTEGRATOR_FEE, SPEND_SAVE, USDC_CONTRACT } from './contracts.ts';

export interface RuleSettings {
  /** Hundredths of a percent, 100 to 5000. Null when only rounding up. */
  percentBps: number | null;
  /** Rounds each payment up to a multiple of this. */
  roundUp: Stroops | null;
  /** The goal it goes into. Null for the pile. */
  goalId: bigint | null;
  /** The day of the month the pile opens, 1 to 28. */
  day: number;
}

/** What the user saw and agreed to. The savings library may only ask for exactly this. */
export type AllowedSaving = { me: string } & (
  | { act: 'newGoal'; target: Stroops; deadline: number; cadence: number; shut: boolean }
  | { act: 'addTo'; goalId: bigint; amount: Stroops }
  | { act: 'takeBack'; goalId: bigint }
  | { act: 'startRule' | 'changeRule'; rule: RuleSettings }
  | { act: 'endRule' }
  | { act: 'openPile'; amount: Stroops }
  | { act: 'payAndSave'; to: string; amount: Stroops; most: Stroops }
  /** For a payment that went out another way. It pays nobody. */
  | { act: 'saveFor'; amount: Stroops; most: Stroops }
);

/** The most Stellar may take. Writing a new goal or rule costs about half an XLM on testnet. */
export const mostFee = (act: AllowedSaving['act']): Stroops =>
  act === 'newGoal' || act === 'startRule' ? ONE : ONE / 2n;

const address = (value: string) => ({ address: value });
const i128 = (value: bigint) => ({ i128: String(value) });
const u64 = (value: bigint | number) => ({ u64: String(value) });
const u32 = (value: number) => ({ u32: value });
const symbol = (value: string) => ({ symbol: value });
/** A deposit so small that a schedule nobody asked for could never take anything. */
export const SMALLEST_DEPOSIT = 1n;

const ruleArgs = ({ percentBps, roundUp, goalId, day }: RuleSettings): unknown[] => [
  {
    map: [
      { key: symbol('percent_bps'), val: percentBps === null ? 'void' : u32(percentBps) },
      { key: symbol('round_up_unit'), val: roundUp === null ? 'void' : i128(roundUp) },
    ],
  },
  // No monthly limit.
  'void',
  { vec: goalId === null ? [symbol('Balance')] : [symbol('Goal'), u64(goalId)] },
  u32(day),
];

/** The one call that does what was agreed: contract, function and every argument. */
function expected(allowed: AllowedSaving): [contract: string, name: string, args: unknown[]] {
  const { me } = allowed;
  const both = [address(me), address(INTEGRATOR)];
  switch (allowed.act) {
    case 'newGoal':
      return [
        GOALS,
        'create_goal',
        [
          address(me),
          i128(allowed.target),
          u64(allowed.deadline),
          u64(allowed.cadence),
          i128(SMALLEST_DEPOSIT),
          { vec: allowed.shut ? [symbol('Lock')] : [symbol('Penalty'), u32(0)] },
          address(INTEGRATOR),
          u32(INTEGRATOR_FEE),
          // No standing permission to collect deposits.
          'void',
        ],
      ];
    case 'addTo':
      return [GOALS, 'deposit', [address(me), u64(allowed.goalId), i128(allowed.amount)]];
    case 'takeBack':
      return [GOALS, 'withdraw', [address(me), u64(allowed.goalId)]];
    case 'startRule':
      return [SPEND_SAVE, 'enroll', [...both, u32(INTEGRATOR_FEE), ...ruleArgs(allowed.rule)]];
    case 'changeRule':
      return [SPEND_SAVE, 'update_settings', [...both, ...ruleArgs(allowed.rule)]];
    case 'endRule':
      return [SPEND_SAVE, 'close', both];
    case 'openPile':
      return [SPEND_SAVE, 'withdraw', [...both, i128(allowed.amount)]];
    case 'payAndSave':
      return [SPEND_SAVE, 'pay_and_save', [...both, address(allowed.to), i128(allowed.amount)]];
    case 'saveFor':
      return [SPEND_SAVE, 'save_for_spend', [...both, i128(allowed.amount)]];
  }
}

interface Transfer {
  to: unknown;
  amount: Stroops;
}

/** Lists every transfer a permission covers. Anything that is not one of ours is refused. */
function transfers(entries: readonly unknown[], me: string): Transfer[] {
  return entries.flatMap((entry) => {
    const call = field(field(entry, 'function'), 'contract_fn');
    const args = field(call, 'args');
    const below = field(entry, 'sub_invocations');
    need(Array.isArray(args) && Array.isArray(below), 'unreadable permission');
    const [first, second, third] = args as unknown[];
    need(args.length === 3 && field(first, 'address') === me, 'permits something else');
    const sum = field(third, 'i128');
    need(typeof sum === 'string' && /^\d+$/.test(sum), 'no amount');
    const amount = BigInt(sum);
    const name = field(call, 'function_name');
    if (field(call, 'contract_address') === GOALS && name === 'deposit') {
      // A deposit into a goal, which moves the same amount and nothing more.
      const moved = transfers(below as unknown[], me);
      need(
        moved.length === 1 && moved[0]!.to === GOALS && moved[0]!.amount === amount,
        'permits another transfer',
      );
      return moved;
    }
    need(
      field(call, 'contract_address') === USDC_CONTRACT &&
        name === 'transfer' &&
        below.length === 0,
      'permits something else',
    );
    return [{ to: field(second, 'address'), amount }];
  });
}

/** Refuses to sign unless the transaction does what the user agreed to and nothing else. */
export function checkSaving(xdr: string, allowed: AllowedSaving): Transaction {
  const { tx, contract, name, args, inner } = openCall(xdr, allowed.me, mostFee(allowed.act));
  const [rightContract, rightName, rightArgs] = expected(allowed);
  need(contract === rightContract && name === rightName, 'wrong contract');
  need(JSON.stringify(args) === JSON.stringify(rightArgs), 'other arguments');
  // Without an end, a lost answer could never be settled.
  need(Number(tx.timeBounds?.maxTime ?? 0) > 0, 'never expires');

  const moved = transfers(inner, allowed.me);
  if (allowed.act === 'addTo') {
    need(
      moved.length === 1 && moved[0]!.to === GOALS && moved[0]!.amount === allowed.amount,
      'permits another transfer',
    );
  } else if (allowed.act === 'payAndSave' || allowed.act === 'saveFor') {
    const pays = allowed.act === 'payAndSave';
    const paid = pays ? moved.filter(({ to }) => to === allowed.to) : [];
    const saved = moved.filter(({ to }) => to === GOALS || to === SPEND_SAVE);
    need(
      paid.length === (pays ? 1 : 0) &&
        paid.every(({ amount }) => amount === allowed.amount) &&
        paid.length + saved.length === moved.length,
      'permits another transfer',
    );
    need(saved.reduce((sum, { amount }) => sum + amount, 0n) <= allowed.most, 'saves too much');
  } else need(moved.length === 0, 'permits a transfer');
  return tx;
}
