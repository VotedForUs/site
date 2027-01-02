/**
 * Story fixtures for the votes list, built from the committed vote data sample
 * (`scripts/fixtures/votes`) by the build's own code, with no selection beyond
 * recency: the newest roll call in each chamber and the newest vote with no
 * roll call. Regenerate with `node --import tsx scripts/generate-votes-panel-fixtures.ts`.
 */
import data from './panels.json';
import type { BillRow } from '../../../utils/finderMatch/index.js';
import type { VoteListRow } from '../../../utils/votesList.js';
import type { MyMembers, PanelEntry } from '../../../utils/votesListView.js';

type Fixture = { row: VoteListRow; entries: PanelEntry[] };

export const houseVote = data.house as unknown as Fixture;
export const senateVote = data.senate as unknown as Fixture;
/** A vote with no roll call — in the sample, a unanimous-consent vote. */
export const voiceVote = { row: data.voice.row as unknown as VoteListRow, entries: [] as PanelEntry[] };
/**
 * The same unanimous-consent vote with its member list: each senator seated that
 * day, a Yea by consent (the sample's Senate roll stands in for that day's seats).
 */
export const consentVote = {
  row: voiceVote.row,
  entries: senateVote.entries.map((e) => ({ ...e, cast: 'Yea' })) as PanelEntry[],
};
export const fixtureBills = data.bills as unknown as BillRow[];

/** A reader who saved New York and pinned two members from elsewhere. */
export const savedMine: MyMembers = {
  state: 'NY',
  members: [houseVote.entries[0].b, senateVote.entries[0].b],
};
