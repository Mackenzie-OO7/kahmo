/** Lets each visitor make a burst of requests, then a steady few per second. */
export class Limiter {
  #seen = new Map<string, { left: number; at: number }>();

  constructor(
    private readonly burst: number,
    private readonly perSecond: number,
    private readonly mostVisitors = 10_000,
  ) {}

  allow(visitor: string, now: number): boolean {
    const old = this.#seen.get(visitor) ?? { left: this.burst, at: now };
    const left = Math.min(this.burst, old.left + ((now - old.at) / 1000) * this.perSecond);
    // Taking it out and putting it back keeps the longest unseen visitor first in line to go.
    this.#seen.delete(visitor);
    if (this.#seen.size >= this.mostVisitors) this.#seen.delete(this.#seen.keys().next().value!);
    this.#seen.set(visitor, { left: left >= 1 ? left - 1 : left, at: now });
    return left >= 1;
  }
}

/**
 * Who is asking. Behind a hosting proxy every request comes from the proxy, which adds the real
 * address at the end of x-forwarded-for. Anything before that is written by the visitor.
 */
export function visitorOf(
  address: string | undefined,
  forwarded: string | string[] | undefined,
  behindProxy: boolean,
): string {
  if (!behindProxy) return address ?? '';
  const last = [forwarded ?? []].flat().join(',').split(',').at(-1)?.trim();
  return last || (address ?? '');
}
