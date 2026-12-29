import { KNOWN } from '../stellar/network.ts';

/** Circle's contract on Stellar testnet, from developers.circle.com/cctp/references/stellar-contracts. */
export const MINTER = 'CDNG7HXAPBWICI2E3AUBP3YZWZELJLYSB6F5CC7WLDTLTHVM74SLRTHP';
/** The contract Stellar gives to Circle's USDC. */
export const USDC_CONTRACT = 'CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA';
/** The only token that can go to another chain. */
export const GOES_ABROAD = KNOWN.find(({ name }) => name === 'USDC')!.asset;
/** The number Circle gave Stellar. */
export const STELLAR = 27;
