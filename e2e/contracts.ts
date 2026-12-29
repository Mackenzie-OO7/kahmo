import type { BrowserContext } from '@playwright/test';
import { SorobanDataBuilder, TransactionBuilder, type Operation } from '@stellar/stellar-sdk/base';
import { DiagnosticEvent, ScVal } from '@stellar/stellar-sdk/xdr';
import { ME } from './ledger.ts';

const SPEND_SAVE = 'CCUFRRPCCE7YVKTG3FWE2RAW5ACMU7KVACTVKDM452C5QFMABAXQTTCN';
const INTEGRATOR = 'GC7MLNIIOOX6RKBL3GFTYNGXWC6AQVGFKY2GPMZI3BYZYC37C7GJOOWP';

type Json = string | number | { [key: string]: Json } | Json[];
const address = (value: string) => ({ address: value });
const i128 = (value: number) => ({ i128: String(Math.round(value * 1e7)) });
const u64 = (value: number | string) => ({ u64: String(value) });
/** A contract keeps the fields of a record in alphabetical order. */
const record = (fields: Record<string, Json>): Json => ({
  map: Object.keys(fields)
    .sort()
    .map((key) => ({ key: { symbol: key }, val: fields[key]! })),
});

export interface PutAside {
  goals: { id: string; target: number; saved: number; days: number; shut: boolean }[];
  /** Null when nothing is put aside with payments. */
  rule: { percent: number; pile: number; goal: string | null } | null;
}

const NOW = () => Math.floor(Date.now() / 1000);

/** A stand-in for the savings contracts. It only answers questions, so nothing can be sent. */
export async function savingsStandIn(context: BrowserContext, has: PutAside): Promise<void> {
  const answers: Record<string, () => Json | null> = {
    user_goals: () => ({
      vec: has.goals.map(({ id, target, saved, days, shut }) =>
        record({
          id: u64(id),
          owner: address(ME),
          integrator: address(INTEGRATOR),
          integrator_fee_bps: { u32: 0 },
          loktin_fee_bps: { u32: 0 },
          target: i128(target),
          deadline: u64(NOW() + days * 86_400),
          cadence: u64(86_400),
          deposit_size: { i128: '1' },
          rule: { vec: shut ? [{ symbol: 'Lock' }] : [{ symbol: 'Penalty' }, { u32: 0 }] },
          start: u64(NOW() - 86_400),
          principal: i128(saved),
          shares: i128(saved),
          last_collected_period: u64(0),
          missed_count: u64(0),
        }),
      ),
    }),
    enrollment: () =>
      has.rule &&
      record({
        user: address(ME),
        integrator: address(INTEGRATOR),
        integrator_fee_bps: { u32: 0 },
        loktin_fee_bps: { u32: 0 },
        skim: record({
          percent_bps: { u32: has.rule.percent * 100 },
          round_up_unit: i128(1),
        }),
        monthly_cap: 'void',
        destination: {
          vec: has.rule.goal ? [{ symbol: 'Goal' }, u64(has.rule.goal)] : [{ symbol: 'Balance' }],
        },
        withdrawal_day: { u32: 5 },
        pending_day: { vec: [{ symbol: 'None' }] },
        principal: i128(has.rule.pile),
        shares: i128(has.rule.pile),
        month_index: { u32: 24_323 },
        saved_this_month: i128(0),
        total_spent: i128(40),
        total_saved: i128(has.rule.pile),
      }),
    // Open today, so the button for taking it out shows too.
    next_window: () => ({ vec: [u64(NOW() - 3600), u64(NOW() + 3600)] }),
    preview_withdraw: () =>
      record({
        amount: i128(12),
        penalty: i128(0),
        loktin_fee: i128(0),
        integrator_fee: i128(0),
        to_user: i128(12),
      }),
    preview_skim: () =>
      record({
        spent: i128(20),
        percent_part: i128(2),
        round_up_part: i128(0),
        skim: i128(2),
        cap_trimmed: i128(0),
        capped: i128(2),
      }),
  };
  const headers = {
    'access-control-allow-origin': '*',
    'access-control-allow-headers': '*',
  };
  await context.route('https://soroban-testnet.stellar.org/**', async (route) => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    const { id, method, params } = route.request().postDataJSON() as {
      id: number;
      method: string;
      params: { transaction: string };
    };
    if (method !== 'simulateTransaction') return route.abort();
    const tx = TransactionBuilder.fromXDR(params.transaction, 'Test SDF Network ; September 2015');
    const { func } = tx.operations[0] as Operation.InvokeHostFunction;
    const { invoke_contract: call } = JSON.parse(JSON.stringify(func)) as {
      invoke_contract: { function_name: string };
    };
    const answer = answers[call.function_name]?.();
    const result = answer
      ? {
          latestLedger: 1000,
          minResourceFee: '1000',
          events: [],
          transactionData: new SorobanDataBuilder().build().toXDR('base64'),
          results: [{ auth: [], xdr: ScVal.fromJson(answer).toXDR('base64') }],
        }
      : {
          latestLedger: 1000,
          error: 'HostError: Error(Contract, #200)',
          events: [
            DiagnosticEvent.fromJson({
              in_successful_contract_call: false,
              event: {
                ext: 'v0',
                contract_id: SPEND_SAVE,
                type_: 'diagnostic',
                body: {
                  v0: {
                    topics: [{ symbol: 'error' }, { error: { contract: 200 } }],
                    data: 'void',
                  },
                },
              },
            }).toXDR('base64'),
          ],
        };
    return route.fulfill({ headers, json: { jsonrpc: '2.0', id, result } });
  });
}
