/**
 * Regenerates the votes list story fixtures (`src/components/votes/fixtures/panels.json`)
 * from the committed vote data sample (`scripts/fixtures/votes`), through the
 * same code the build uses: the newest roll call in each chamber, the newest
 * vote with no roll call, and the bills they were on.
 *
 * ```bash
 * node --import tsx scripts/generate-votes-panel-fixtures.ts
 * ```
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { BillRow } from '../src/utils/finderMatch/index.js';
import type { VoteListRow } from '../src/utils/votesList.js';
import type { PanelEntry } from '../src/utils/votesListView.js';
import { readVotesData, type VotesData } from '../src/utils/votesData.js';
import { toBillRow } from './build-finder-index.js';
import { toVoteMember, toVotesList } from './build-votes-index.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const FIXTURE_DATA = path.join(ROOT, 'scripts', 'fixtures', 'votes');
const OUT = path.join(ROOT, 'src', 'components', 'votes', 'fixtures', 'panels.json');

type Fixture = { row: VoteListRow; entries: PanelEntry[] };
export type PanelFixtures = { house: Fixture; senate: Fixture; voice: { row: VoteListRow }; bills: BillRow[] };

/**
 * The fixtures, from vote data.
 *
 * @param data - Vote data holding at least one roll call per chamber and one vote with no roll call
 * @returns The panel fixtures
 * @throws When the data lacks one of them
 */
export function panelFixtures(data: VotesData): PanelFixtures {
  const { rows, casts } = toVotesList(data);
  const pick = (test: (row: VoteListRow) => boolean, what: string): VoteListRow => {
    const row = rows.find(test);
    if (!row) throw new Error(`the vote data has no ${what}`);
    return row;
  };
  const entriesOf = (row: VoteListRow): PanelEntry[] => Object.entries(casts.get(row.i) ?? {})
    .flatMap(([b, cast]) => {
      const leg = data.legislators.get(b);
      if (!leg) return [];
      const [last, full, p, s, d] = toVoteMember(leg);
      return [{ b, last, full, p, s, ...(d === undefined ? {} : { d }), cast }];
    })
    .sort((a, b) => a.last.localeCompare(b.last) || a.b.localeCompare(b.b));

  const house = pick((r) => r.c === 'house' && r.r !== undefined, 'House roll call');
  const senate = pick((r) => r.c === 'senate' && r.r !== undefined, 'Senate roll call');
  const voice = pick((r) => r.k !== undefined, 'vote with no roll call');
  const billIds = [...new Set([house.b, senate.b, voice.b])];
  return {
    house: { row: house, entries: entriesOf(house) },
    senate: { row: senate, entries: entriesOf(senate) },
    voice: { row: voice },
    bills: billIds.map((id) => toBillRow(data, data.bills.get(id)!)),
  };
}

if (process.argv[1] && import.meta.url === `file://${process.argv[1]}`) {
  fs.writeFileSync(OUT, `${JSON.stringify(panelFixtures(readVotesData(FIXTURE_DATA)))}\n`);
  console.log(`Wrote ${OUT}`);
}
