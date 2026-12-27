import { ledgerOf, type Archive } from './archive.ts';
import { getPage, UpstreamError, type Call, type PoolEvent } from './upstream.ts';

const PAGE = 1000;

/** Copies events from one source until it is caught up, or until the source hands over. */
async function copyFrom(
  call: Call,
  archive: Archive,
  contracts: readonly string[],
): Promise<'caught up' | 'handed over'> {
  let from: { ledger: number } | { cursor: string } = { ledger: archive.tip };
  let held: PoolEvent[] = [];
  for (;;) {
    let page;
    try {
      page = await getPage(call, contracts, from, PAGE);
    } catch (error) {
      if (error instanceof UpstreamError && error.error.code === -32002) {
        // Everything before the handover ledger has been sent, so held events are complete.
        const { fromLedger } = error.error.data as { fromLedger: number };
        if (!Number.isSafeInteger(fromLedger))
          throw new Error('handover without a ledger', { cause: error });
        if (fromLedger > archive.tip) await archive.add(held, fromLedger);
        return 'handed over';
      }
      throw error;
    }
    held.push(...page.events);
    const reached = ledgerOf(page.cursor);
    const full = page.events.length === PAGE;
    // The ledger the cursor sits in may still have more events. Keep those for the next page.
    const tip = full ? reached : Math.min(reached, page.latestLedger + 1);
    if (tip > archive.tip) {
      await archive.add(
        held.filter((event) => event.ledger < tip),
        tip,
      );
      held = held.filter((event) => event.ledger >= tip);
    }
    if (!full && reached >= page.latestLedger) return 'caught up';
    if ('cursor' in from && from.cursor === page.cursor) return 'caught up';
    from = { cursor: page.cursor };
  }
}

/** Fills the archive: old events from another history server, the rest from Stellar RPC. */
export async function collect(
  archive: Archive,
  contracts: readonly string[],
  rpc: Call,
  older: Call | null,
): Promise<void> {
  const health = (await rpc('getHealth')) as { oldestLedger?: number };
  const oldest = Number(health.oldestLedger);
  if (!Number.isSafeInteger(oldest)) throw new Error('no health answer');
  if (archive.tip < oldest + 1000) {
    if (!older) throw new Error('events are older than the RPC keeps, and no older source is set');
    await copyFrom(older, archive, contracts);
    if (archive.tip < oldest) throw new Error('there is a gap between the two sources');
  }
  await copyFrom(rpc, archive, contracts);
}
