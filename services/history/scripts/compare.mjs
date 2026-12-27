/**
 * Compares our saved events with StellarExpert, which collects them on its own.
 * Every event must be there, in the same order, with the same content.
 * Run with: npm run history:compare
 */
import { readFile } from 'node:fs/promises';

const folder = process.env.DATA ?? 'data/history';
const { tip } = JSON.parse(await readFile(`${folder}/state.json`, 'utf8'));
const ours = new Map();
for (const line of (await readFile(`${folder}/events.jsonl`, 'utf8')).split('\n')) {
  if (!line) continue;
  const { contractId, topic, value } = JSON.parse(line);
  ours.set(contractId, [...(ours.get(contractId) ?? []), `${topic.join()} ${value}`]);
}

async function theirs(contract) {
  const found = [];
  for (let cursor = ''; ;) {
    const url = `https://api.stellar.expert/explorer/testnet/contract/${contract}/events?order=asc&limit=200${cursor}`;
    const answer = await fetch(url, { signal: AbortSignal.timeout(20_000) });
    if (!answer.ok) throw new Error(`StellarExpert answered ${answer.status}`);
    const { records } = (await answer.json())._embedded;
    for (const { id, topicsXdr, bodyXdr } of records)
      if (Number(BigInt(id.split('-')[0]) >> 32n) < tip)
        found.push(`${topicsXdr.join()} ${bodyXdr}`);
    if (records.length < 200) return found;
    cursor = `&cursor=${records.at(-1).paging_token}`;
  }
}

let same = true;
for (const [contract, events] of ours) {
  const other = await theirs(contract);
  const first = events.findIndex((event, i) => event !== other[i]);
  const fine = first === -1 && events.length === other.length;
  same &&= fine;
  process.stdout.write(
    `${fine ? 'same' : 'DIFFERENT'}  ${contract}  ours ${events.length}, theirs ${other.length}${first === -1 ? '' : `, first difference at ${first + 1}`}\n`,
  );
}
process.exitCode = same ? 0 : 1;
