import { KNOWN, type Asset } from '../stellar/network.ts';

/** Loktin's savings contracts on testnet. They hold USDC and nothing else. */
export const GOALS = 'CCJH2IRI7JVZ7JV7J4XLUPVIPVMLG2HB7OBDQC2F3XLPVOVBH3QQVP4Z';
export const SPEND_SAVE = 'CCUFRRPCCE7YVKTG3FWE2RAW5ACMU7KVACTVKDM452C5QFMABAXQTTCN';
/** USDC the way contracts see it. */
export const USDC_CONTRACT = 'CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA';
export const USDC: Asset = KNOWN.find(({ name }) => name === 'USDC')!.asset;

/** The app the contracts are told about. It asks for no fee. */
export const INTEGRATOR = 'GC7MLNIIOOX6RKBL3GFTYNGXWC6AQVGFKY2GPMZI3BYZYC37C7GJOOWP';
export const INTEGRATOR_FEE = 0;

export const isSavings = (address: unknown): boolean => address === GOALS || address === SPEND_SAVE;
