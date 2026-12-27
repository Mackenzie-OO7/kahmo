export const MIN_LENGTH = 6;

export type PinProblem = 'short' | 'repeated' | 'sequence' | 'common';

const COMMON = new Set([
  '112233',
  '121212',
  '123123',
  '123321',
  '131313',
  '159753',
  '147258',
  '102030',
  '696969',
  '789456',
  '101010',
  '007007',
  '654321',
  '123654',
  '147852',
  '520520',
  'password',
  'password1',
  'qwerty',
  'qwerty123',
  'qwertyuiop',
  'iloveyou',
  'abc123',
  'letmein',
  'welcome',
  'stellar',
  'bitcoin',
]);

function isSequence(text: string): boolean {
  const steps = new Set<number>();
  for (let i = 1; i < text.length; i++) steps.add(text.charCodeAt(i) - text.charCodeAt(i - 1));
  const [step] = steps;
  return steps.size === 1 && (step === 1 || step === -1);
}

/** Refuses the PINs people guess first. Returns null when it is fine to use. */
export function pinProblem(pin: string): PinProblem | null {
  if ([...pin].length < MIN_LENGTH) return 'short';
  const lower = pin.toLowerCase();
  if (new Set(lower).size === 1) return 'repeated';
  if (isSequence(lower) || lower === '1234567890') return 'sequence';
  if (COMMON.has(lower)) return 'common';
  return null;
}

const FREE_TRIES = 5;
const LONGEST_WAIT = 15 * 60_000;

/** Wait before the next try: none for five tries, then 30 s doubling up to 15 minutes. */
export function waitAfter(failures: number): number {
  if (failures < FREE_TRIES) return 0;
  return Math.min(30_000 * 2 ** Math.min(failures - FREE_TRIES, 20), LONGEST_WAIT);
}
