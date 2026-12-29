import { createLoktin } from '@loktin/sdk';
import { SpendSave } from '@loktin/sdk/spend-save';
import { TargetSavings } from '@loktin/sdk/target-savings';
import { NETWORK } from '../stellar/network.ts';
import { INTEGRATOR, INTEGRATOR_FEE } from './contracts.ts';

/** Signs one transaction and hands it back. The library sends it. */
export type Sign = (xdr: string) => Promise<{ signedTxXdr: string; signerAddress: string }>;

/** The part of the savings library the app uses. Loaded only when somebody saves. */
export interface Kit {
  goals: Pick<
    TargetSavings,
    'userGoals' | 'createGoal' | 'deposit' | 'withdraw' | 'previewWithdraw'
  >;
  rule: Pick<
    SpendSave,
    | 'enrollment'
    | 'enroll'
    | 'updateSettings'
    | 'close'
    | 'withdraw'
    | 'payAndSave'
    | 'saveForSpend'
    | 'previewSkim'
    | 'nextWindow'
  >;
}

export function openKit(address: string, sign: Sign): Kit {
  const loktin = createLoktin({
    network: 'testnet',
    rpcUrl: NETWORK.rpc,
    publicKey: address,
    signer: { signTransaction: (xdr) => sign(xdr) },
  });
  const app = { integrator: INTEGRATOR, integratorFeeBps: INTEGRATOR_FEE };
  return { goals: new TargetSavings(loktin, app), rule: new SpendSave(loktin, app) };
}
