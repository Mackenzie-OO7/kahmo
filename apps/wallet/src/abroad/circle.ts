import type { Stroops } from '../lib/money.ts';
import { Unreachable, type Fetch } from '../stellar/horizon.ts';
import { STELLAR } from './contracts.ts';

const CIRCLE = 'https://iris-api-sandbox.circle.com/v2';

export interface Circle {
  /** What it costs to get `amount` to another chain, on top of the amount itself. */
  shipping(domain: number, amount: Stroops): Promise<Stroops>;
  /** Null while Circle has not seen the transaction. */
  delivery(hash: string): Promise<'going' | 'there' | 'failed' | null>;
}

/** Everything Circle knows about one delivery, with the signed message that can finish it. */
export const recordOf = (hash: string): string =>
  `${CIRCLE}/messages/${STELLAR}?transactionHash=${hash}`;

const isWhole = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;

export function createCircle(fetcher: Fetch = (url, init) => fetch(url, init)): Circle {
  async function get(path: string): Promise<unknown> {
    try {
      const response = await fetcher(`${CIRCLE}${path}`, {
        signal: AbortSignal.timeout(15_000),
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        cache: 'no-store',
      });
      if (response.status === 404) return null;
      if (response.status !== 200) throw new Error();
      return (await response.json()) as unknown;
    } catch {
      throw new Unreachable('circle');
    }
  }

  return {
    async shipping(domain, amount) {
      const list = await get(`/burn/USDC/fees/${STELLAR}/${domain}?forward=true`);
      const fee = (Array.isArray(list) ? (list as unknown[]) : []).find(
        (one) => (one as { finalityThreshold?: unknown } | null)?.finalityThreshold === 2000,
      ) as { minimumFee?: unknown; forwardFee?: { med?: unknown } } | undefined;
      const forward = fee?.forwardFee?.med;
      const points = fee?.minimumFee;
      if (!isWhole(forward) || typeof points !== 'number' || !(points >= 0 && points < 100))
        throw new Unreachable('bad answer: fees');
      // The share is in hundredths of a percent, with up to two more digits. It is taken from
      // everything that leaves, so it is worked out backwards and rounded up.
      const share = BigInt(Math.ceil(Math.round(points * 1e6) / 1e4));
      const least = amount / 10n + BigInt(forward);
      const all = (least * 1_000_000n + (999_999n - share)) / (1_000_000n - share);
      // Other chains keep six digits after the point and Stellar keeps seven.
      return all * 10n - amount;
    },

    async delivery(hash) {
      const answer = await get(`/messages/${STELLAR}?transactionHash=${hash}`);
      const messages = (answer as { messages?: unknown } | null)?.messages;
      const [message] = (Array.isArray(messages) ? messages : []) as { forwardState?: unknown }[];
      if (!message) return null;
      // Confirmed means that the receiver has it. Circle calls it complete once that chain can't
      // undo it any more, which takes OP a quarter of an hour.
      const state = String(message.forwardState);
      if (state === 'FAILED') return 'failed';
      return ['CONFIRMED', 'COMPLETE'].includes(state) ? 'there' : 'going';
    },
  };
}
