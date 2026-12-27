/** Small steady numbers from an address, for pictures only. Never used for safety. */
export function seeded(text: string): (below: number) => number {
  let state = 2166136261;
  for (let i = 0; i < text.length; i++) state = Math.imul(state ^ text.charCodeAt(i), 16777619);
  return (below) => {
    state = Math.imul(state ^ (state >>> 15), 2246822507);
    state = Math.imul(state ^ (state >>> 13), 3266489909);
    state ^= state >>> 16;
    return (state >>> 0) % below;
  };
}

/** How many things to draw for an amount: a few for a little, never more than `most`. */
export function pile(stroops: bigint, most: number): number {
  const whole = Number(stroops / 10_000_000n);
  if (stroops === 0n) return 0;
  return Math.min(most, Math.max(1, Math.round(Math.log2(whole + 1) * 1.6)));
}
