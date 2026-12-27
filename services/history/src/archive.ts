import { appendFile, mkdir, readFile, rename, truncate, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { readEvent, type PoolEvent } from './upstream.ts';

/** Ledger number held in an event id or cursor. */
export const ledgerOf = (id: string): number => Number(BigInt(id.split('-')[0]!) >> 32n);

export const cursorAt = (ledger: number): string =>
  `${(BigInt(ledger) << 32n).toString().padStart(19, '0')}-0000000000`;

/** Every event of our contracts, in order, in memory and in a file that only grows. */
export class Archive {
  #events: PoolEvent[] = [];
  /** Everything before this ledger is complete. */
  #tip: number;

  private constructor(
    readonly start: number,
    private readonly folder: string | null,
  ) {
    this.#tip = start;
  }

  static async open(start: number, folder: string | null): Promise<Archive> {
    const archive = new Archive(start, folder);
    if (!folder) return archive;
    await mkdir(folder, { recursive: true });
    const [lines, state] = await Promise.all([
      readFile(join(folder, 'events.jsonl'), 'utf8').catch(() => ''),
      readFile(join(folder, 'state.json'), 'utf8').catch(() => ''),
    ]);
    if (!state) {
      await writeFile(join(folder, 'events.jsonl'), '');
      return archive;
    }
    // The state is written last, so lines past it are from a write that was cut off.
    const { tip, bytes } = JSON.parse(state) as { tip: number; bytes: number };
    const kept = Buffer.from(lines).subarray(0, bytes);
    if (kept.length !== bytes) throw new Error('the event file is shorter than it should be');
    if (Buffer.byteLength(lines) > bytes) await truncate(join(folder, 'events.jsonl'), bytes);
    const text = kept.toString('utf8');
    archive.#events = text
      .split('\n')
      .filter(Boolean)
      .map((line) => readEvent(JSON.parse(line)));
    archive.#tip = tip;
    archive.#bytes = bytes;
    return archive;
  }

  #bytes = 0;

  get tip(): number {
    return this.#tip;
  }

  get events(): readonly PoolEvent[] {
    return this.#events;
  }

  /** Adds complete ledgers up to, but not including, `tip`. */
  async add(events: readonly PoolEvent[], tip: number): Promise<void> {
    if (tip < this.#tip) throw new Error('the archive can not go back');
    let last = this.#events.at(-1)?.id ?? '';
    const fresh: PoolEvent[] = [];
    for (const event of events) {
      if (event.id <= last) continue;
      if (event.ledger < this.#tip) throw new Error(`event ${event.id} is older than the archive`);
      if (event.ledger >= tip) throw new Error(`event ${event.id} is past the new tip`);
      fresh.push(event);
      last = event.id;
    }
    if (this.folder) {
      const text = fresh.map((event) => `${JSON.stringify(event)}\n`).join('');
      if (text) await appendFile(join(this.folder, 'events.jsonl'), text, { flush: true });
      this.#bytes += Buffer.byteLength(text);
      const next = join(this.folder, 'state.next.json');
      await writeFile(next, JSON.stringify({ tip, bytes: this.#bytes }), { flush: true });
      await rename(next, join(this.folder, 'state.json'));
    }
    this.#events.push(...fresh);
    this.#tip = tip;
  }

  /** Events from a ledger, or after a cursor, that belong to `contracts` and are before `before`. */
  page(
    from: { ledger: number } | { cursor: string },
    before: number,
    contracts: ReadonlySet<string>,
    limit: number,
  ): PoolEvent[] {
    let [low, high] = [0, this.#events.length];
    const isBefore = (event: PoolEvent) =>
      'cursor' in from ? event.id <= from.cursor : event.ledger < from.ledger;
    while (low < high) {
      const middle = (low + high) >> 1;
      if (isBefore(this.#events[middle]!)) low = middle + 1;
      else high = middle;
    }
    const page: PoolEvent[] = [];
    for (let i = low; i < this.#events.length && page.length < limit; i++) {
      const event = this.#events[i]!;
      if (event.ledger >= before) break;
      if (contracts.has(event.contractId)) page.push(event);
    }
    return page;
  }
}
