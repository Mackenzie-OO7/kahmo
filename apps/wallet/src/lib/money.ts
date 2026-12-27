/** Amounts are whole stroops (1 unit = 10,000,000). Floating point never touches money. */
export type Stroops = bigint;

export const ONE = 10_000_000n;
export const MAX_AMOUNT = 9_223_372_036_854_775_807n;

export type AmountProblem = 'empty' | 'format' | 'decimals' | 'zero' | 'large';

export type ParsedAmount = { ok: true; value: Stroops } | { ok: false; problem: AmountProblem };

/** Reads what a person types. Commas only count as thousands marks when they sit in the right places. */
export function parseAmount(input: string): ParsedAmount {
  const text = input.trim();
  if (!text) return { ok: false, problem: 'empty' };
  if (!/^(\d+|\d{1,3}(,\d{3})+)?(\.\d*)?$/.test(text) || !/\d/.test(text))
    return { ok: false, problem: 'format' };
  const [whole = '', part = ''] = text.replaceAll(',', '').split('.');
  if (part.length > 7) return { ok: false, problem: 'decimals' };
  if (whole.length > 15) return { ok: false, problem: 'large' };
  const value = BigInt(whole || '0') * ONE + BigInt(part.padEnd(7, '0'));
  if (value === 0n) return { ok: false, problem: 'zero' };
  if (value > MAX_AMOUNT) return { ok: false, problem: 'large' };
  return { ok: true, value };
}

/** Exact text the Stellar SDK accepts, such as "1234.5". */
export function toDecimal(value: Stroops): string {
  if (value < 0n) return `-${toDecimal(-value)}`;
  const part = (value % ONE).toString().padStart(7, '0').replace(/0+$/, '');
  return `${value / ONE}${part ? `.${part}` : ''}`;
}

/** Text for people, such as "1,234.5". Never rounds: hiding a digit could hide money. */
export function showAmount(value: Stroops): string {
  const [whole = '0', part] = toDecimal(value).split('.');
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return part ? `${grouped}.${part}` : grouped;
}

/** Reads an exact decimal from Horizon. Throws if it is not one. */
export function fromDecimal(text: string): Stroops {
  const match = /^(\d+)(?:\.(\d{1,7}))?$/.exec(text);
  if (!match) throw new Error('not an exact amount');
  return BigInt(match[1]!) * ONE + BigInt((match[2] ?? '').padEnd(7, '0'));
}
