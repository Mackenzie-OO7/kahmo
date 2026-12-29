import type { BrowserContext } from '@playwright/test';
import { SorobanDataBuilder, TransactionBuilder, type Operation } from '@stellar/stellar-sdk/base';
import { ScVal, SorobanAuthorizationEntry } from '@stellar/stellar-sdk/xdr';

/** An example from EIP-55. Nobody uses it here. */
export const ABROAD = '0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAed';

export interface Shipping {
  /** In millionths, which is how Circle counts. */
  fee: number;
  delivered: boolean;
  failed: boolean;
  /** How often the page asked for the price and for the delivery. */
  asked: { price: number; delivery: number };
}

const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };

/** A stand-in for Circle, and for the server that says what a contract call needs. */
export async function circleStandIn(context: BrowserContext): Promise<Shipping> {
  const shipping: Shipping = {
    fee: 60_500,
    delivered: false,
    failed: false,
    asked: { price: 0, delivery: 0 },
  };
  await context.route('https://iris-api-sandbox.circle.com/**', (route) => {
    if (route.request().url().includes('/fees/')) {
      shipping.asked.price++;
      const forwardFee = { low: 1, med: shipping.fee, high: 900_000 };
      const json = [{ finalityThreshold: 2000, minimumFee: 0, forwardFee }];
      return route.fulfill({ headers: CORS, json });
    }
    shipping.asked.delivery++;
    const forwardState = shipping.delivered ? 'COMPLETE' : shipping.failed ? 'FAILED' : 'PENDING';
    return route.fulfill({ headers: CORS, json: { messages: [{ forwardState }] } });
  });
  await context.route('https://soroban-testnet.stellar.org/**', async (route) => {
    if (route.request().method() === 'OPTIONS')
      return route.fulfill({ status: 204, headers: CORS });
    const { id, method, params } = route.request().postDataJSON() as {
      id: number;
      method: string;
      params: { transaction: string };
    };
    const answer = (result: unknown) =>
      route.fulfill({ headers: CORS, json: { jsonrpc: '2.0', id, result } });
    if (method === 'getHealth') return answer({ status: 'healthy', latestLedger: 9 });
    if (method !== 'simulateTransaction') return route.fallback();
    const tx = TransactionBuilder.fromXDR(params.transaction, 'Test SDF Network ; September 2015');
    const { func } = tx.operations[0] as Operation.InvokeHostFunction;
    const { invoke_contract: call } = JSON.parse(JSON.stringify(func)) as {
      invoke_contract: { function_name: string };
    };
    if (!['approve', 'deposit_for_burn_with_hook'].includes(call.function_name))
      return route.fallback();
    const auth = SorobanAuthorizationEntry.fromJson({
      credentials: 'source_account',
      root_invocation: { function: { contract_fn: call }, sub_invocations: [] },
    });
    return answer({
      latestLedger: 9,
      minResourceFee: '50000',
      events: [],
      transactionData: new SorobanDataBuilder().build().toXDR('base64'),
      results: [{ auth: [auth.toXDR('base64')], xdr: ScVal.fromJson('void').toXDR('base64') }],
    });
  });
  return shipping;
}
