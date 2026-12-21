/**
 * What one vote's HTML is built from, and the orders its views read in.
 *
 * The HTML is written once, grouped by state. The other views are the same
 * member elements in another order: CSS lays them out, and `vfu-vote-event`
 * moves them into that order so reading and keyboard order follow the screen.
 * {@link compareForView} is the one definition of each order, used by the
 * element in the browser and by the tests.
 */
import { CAST_ORDER, type PanelEntry } from '../../utils/votesListView.js';
import { comparePartyLetters, type VoteListRow } from '../../utils/votesList.js';
import { stateNameFromCode } from '../../utils/stateNames.js';

/** The ways the roll can be shown. The HTML is always in the first. */
export const VOTE_EVENT_VIEWS = ['state', 'cast', 'party'] as const;
export type VoteEventView = (typeof VOTE_EVENT_VIEWS)[number];

export const VOTE_EVENT_VIEW_LABELS: Record<VoteEventView, string> = {
  state: 'By state',
  cast: 'By vote',
  party: 'By party',
};

/** What the member elements carry for sorting: the `data-*` attributes, read back. */
export type MemberKey = Pick<PanelEntry, 'b' | 'last' | 'p' | 's' | 'cast'> & { d?: number };

const castRank = (cast: string) => {
  const i = (CAST_ORDER as readonly string[]).indexOf(cast);
  return i < 0 ? CAST_ORDER.length : i;
};

const byName = (a: MemberKey, b: MemberKey) => a.last.localeCompare(b.last) || a.b.localeCompare(b.b);
/** A state's name as the heading shows it; a code with no name sorts after every state. */
const stateName = (code: string) => stateNameFromCode(code) || `\uffff${code}`;
const byState = (a: MemberKey, b: MemberKey) =>
  stateName(a.s).localeCompare(stateName(b.s)) || (a.d ?? 0) - (b.d ?? 0) || byName(a, b);

/**
 * The order of a view.
 *
 * - state: state by name A–Z (Alabama before Alaska), district, surname —
 *   the order the HTML is written in
 * - cast: Yea, Nay, Present, Not voting; then party (D, R, I); then surname
 * - party: party (D, R, I); then cast; then surname
 */
export function compareForView(view: VoteEventView): (a: MemberKey, b: MemberKey) => number {
  switch (view) {
    case 'cast':
      return (a, b) => castRank(a.cast) - castRank(b.cast) || comparePartyLetters(a.p, b.p) || byName(a, b);
    case 'party':
      return (a, b) => comparePartyLetters(a.p, b.p) || castRank(a.cast) - castRank(b.cast) || byName(a, b);
    default:
      return byState;
  }
}

/** The group a member starts in a view, for the label a one-column layout shows. */
export function groupOf(view: VoteEventView, m: MemberKey): string {
  if (view === 'cast') return m.cast;
  if (view === 'party') return m.p;
  return m.s;
}

/** One state's delegation on this vote. */
export type StateGroup = {
  state: string;
  name: string;
  members: PanelEntry[];
  counts: Array<{ cast: string; n: number }>;
};

/** Casts on a list of members, in {@link CAST_ORDER}, empty ones left out. */
export function castCounts(members: PanelEntry[]): Array<{ cast: string; n: number }> {
  return CAST_ORDER.map((cast) => ({ cast, n: members.filter((m) => m.cast === cast).length })).filter((c) => c.n > 0);
}

/** Members by state, A–Z by the state's name, each by district then surname. */
export function stateGroups(entries: PanelEntry[]): StateGroup[] {
  const map = new Map<string, PanelEntry[]>();
  for (const e of [...entries].sort(compareForView('state'))) map.set(e.s, [...(map.get(e.s) ?? []), e]);
  return [...map].map(([state, members]) => ({
    state,
    name: stateNameFromCode(state) || 'State unknown',
    members,
    counts: castCounts(members),
  }));
}

/** The vote's tally: the official one on a roll call, else counted from the members. */
export function tally(row: VoteListRow, entries: PanelEntry[]): Array<{ cast: string; n: number }> {
  if (row.y) return CAST_ORDER.map((cast, i) => ({ cast, n: row.y![i] }));
  return castCounts(entries);
}

/** Parties on the vote, in D, R, I order, with how many members each had. */
export function parties(entries: PanelEntry[]): Array<{ party: string; n: number }> {
  const map = new Map<string, number>();
  for (const e of entries) map.set(e.p, (map.get(e.p) ?? 0) + 1);
  return [...map].sort(([a], [b]) => comparePartyLetters(a, b)).map(([party, n]) => ({ party, n }));
}
