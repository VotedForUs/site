/**
 * Story fixtures for the votes list, taken from real data: a House roll and a
 * Senate roll on which some members broke with their party, and a voice vote.
 * Regenerate from `public/votes/` if the shapes change.
 */
import data from './panels.json';
import type { BillRow } from '../../../utils/finderMatch/index.js';
import type { VoteListRow } from '../../../utils/votesList.js';
import type { MyMembers, PanelEntry } from '../../../utils/votesListView.js';

type Fixture = { row: VoteListRow; entries: PanelEntry[] };

export const houseVote = data.house as unknown as Fixture;
export const senateVote = data.senate as unknown as Fixture;
export const voiceVote = { row: data.voice.row as unknown as VoteListRow, entries: [] as PanelEntry[] };
export const fixtureBills = data.bills as unknown as BillRow[];

/** A reader who saved New York and pinned two members from elsewhere. */
export const savedMine: MyMembers = {
  state: 'NY',
  members: [houseVote.entries[0].b, senateVote.entries[0].b],
};
