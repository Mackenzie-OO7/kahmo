import { Contract } from '@stellar/stellar-sdk/base';
import { Api, assembleTransaction, Server } from '@stellar/stellar-sdk/rpc';
import { ScVal } from '@stellar/stellar-sdk/xdr';
import { Unreachable } from '../stellar/horizon.ts';
import { NETWORK } from '../stellar/network.ts';
import { builder, type AccountState } from '../stellar/payment.ts';
import type { Call } from './guard.ts';

/** Builds contract calls. Kept apart, so only someone who sends abroad ever loads it. */
export interface Builder {
  ledger(): Promise<number>;
  /** The transaction with what the network says it needs, not signed yet. */
  build(from: AccountState, now: number, call: Call): Promise<string>;
}

/** What Stellar gets on top of the cost of the call itself. */
const TIP = 10_000n;
const TRIES = 8;

export function openBuilder(server = new Server(NETWORK.rpc, { timeout: 15_000 })): Builder {
  const ask = async <T>(question: () => Promise<T>): Promise<T> => {
    try {
      return await question();
    } catch {
      throw new Unreachable('rpc');
    }
  };
  return {
    ledger: () => ask(async () => (await server.getHealth()).latestLedger),
    async build(from, now, { contract, name, args }) {
      const values = args.map((arg) => ScVal.fromJson(arg as Parameters<typeof ScVal.fromJson>[0]));
      const raw = builder(from, TIP, now)
        .addOperation(new Contract(contract).call(name, ...values))
        .build();
      for (let attempt = 1; ; attempt++) {
        const answer = await ask(() => server.simulateTransaction(raw));
        if (Api.isSimulationSuccess(answer))
          return assembleTransaction(raw, answer).build().toXDR();
        // This server can be a few seconds behind, and not know about the first transaction yet.
        if (attempt === TRIES) throw new Error('the contract refused');
        await new Promise((resolve) => setTimeout(resolve, 1500));
      }
    },
  };
}
