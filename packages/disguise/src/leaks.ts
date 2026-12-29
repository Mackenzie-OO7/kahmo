/** Words that give a wallet away. Checked against everything a disguised screen shows. */
const GIVEAWAYS: readonly [string, RegExp][] = [
  ['address or key', /\b[GCSMTXP][A-Z2-7]{55,68}\b/],
  ['shortened address', /\b[GCM][A-Z2-7]{3,}(?:\.{2,3}|…)[A-Z2-7]{3,}\b/],
  ['address or key', /\b0x[0-9a-f]{4,}/i],
  ['transaction id', /\b[0-9a-f]{64}\b/i],
  ['token code', /\b(?:XLM|USDC|EURC|USDT|BTC|ETH)\b/i],
  [
    'network name',
    /\b(?:stellar|soroban|lumens?|horizon|testnet|mainnet|friendbot|ethereum|arbitrum|polygon|avalanche|sepolia)\b/i,
  ],
  [
    'money word',
    /\b(?:wallet|crypto(?:currency)?|blockchain|ledger|coin|token|dollars?|euros?|naira|payment|pay|paid|balance|bank|transaction|trustline|stablecoin|seed phrase|recovery phrase)\b/i,
  ],
  ['currency sign', /[$€£₦₿]/],
  ['app name', /kahmo/i],
];

export interface Leak {
  kind: string;
  text: string;
}

/** Finds anything in `text` that a disguised screen must not show. */
export function findLeaks(text: string, alsoHide: readonly string[] = []): Leak[] {
  const leaks: Leak[] = [];
  for (const [kind, pattern] of GIVEAWAYS) {
    for (const match of text.matchAll(new RegExp(pattern, `${pattern.flags}g`)))
      leaks.push({ kind, text: match[0] });
  }
  for (const secret of alsoHide)
    if (secret && text.includes(secret)) leaks.push({ kind: 'real detail', text: secret });
  return leaks;
}
