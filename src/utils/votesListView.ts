/**
 * What the votes list says about a vote, and how it narrows: labels, day
 * grouping, search, filters and the panel's member entries. Pure, so the page,
 * the panel treatments, the custom element and the tests all read one copy.
 */
import { normalise, searchBills, type BillRow } from './finderMatch/index.js';
import type { VoteListRow, VoteMember, VoteTally, PartySplit } from './votesList.js';

/** The day headings and times read in Washington's zone. */
export const LIST_TIME_ZONE = 'America/New_York';

const dayFormat = new Intl.DateTimeFormat('en-US', {
  weekday: 'long', month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC',
});
const timeFormat = new Intl.DateTimeFormat('en-US', {
  hour: 'numeric', minute: '2-digit', timeZone: LIST_TIME_ZONE,
});

/** "House" / "Senate". */
export function chamberLabel(chamber: VoteListRow['c']): string {
  return chamber === 'senate' ? 'Senate' : 'House';
}

/** "Passed" / "Rejected", or '' when the data has no result. */
export function resultLabel(result: string | undefined): string {
  if (!result) return '';
  return result.charAt(0).toUpperCase() + result.slice(1).toLowerCase();
}

/** "218–212". */
export function tallyLabel(tally: VoteTally): string {
  return `${tally[0]}–${tally[1]}`;
}

/** "R 216–2 · D 2–210". */
export function partySplitLabel(split: PartySplit): string {
  return split.map(([party, yea, nay]) => `${party} ${yea}–${nay}`).join(' · ');
}

/** "Wednesday, December 2, 2026" for `2026-12-02`. */
export function dayLabel(day: string): string {
  const date = new Date(`${day}T00:00:00Z`);
  return Number.isNaN(date.getTime()) ? day : dayFormat.format(date);
}

/** "4:28 PM" Eastern, or '' with no time. */
export function timeLabel(time: string | undefined): string {
  if (!time) return '';
  const date = new Date(time);
  return Number.isNaN(date.getTime()) ? '' : timeFormat.format(date);
}

/** Rows already newest first → one group per day, in order. */
export function groupByDay(rows: VoteListRow[]): Array<{ day: string; rows: VoteListRow[] }> {
  const groups: Array<{ day: string; rows: VoteListRow[] }> = [];
  for (const row of rows) {
    const last = groups[groups.length - 1];
    if (last?.day === row.d) last.rows.push(row);
    else groups.push({ day: row.d, rows: [row] });
  }
  return groups;
}

/** The final-vote tag: "Final House vote". */
export function finalLabel(row: Pick<VoteListRow, 'c' | 'f'>): string {
  return row.f ? `Final ${chamberLabel(row.c)} vote` : '';
}

/** Filters the toggles set. Empty means everything. */
export type VoteFilters = {
  chamber?: VoteListRow['c'];
  result?: 'passed' | 'rejected';
  final?: boolean;
};

export function filterVotes(rows: VoteListRow[], filters: VoteFilters): VoteListRow[] {
  return rows.filter(row =>
    (!filters.chamber || row.c === filters.chamber) &&
    (!filters.result || (row.s ?? '').toLowerCase() === filters.result) &&
    (!filters.final || row.f === 1));
}

/** True when any toggle is set. */
export function hasFilters(filters: VoteFilters): boolean {
  return Boolean(filters.chamber || filters.result || filters.final);
}

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];

/**
 * A query that names a date: `2026-05-13`, `2026-05`, `may 13`, `may 13 2026`,
 * `13 may`, `5/13`, `5/13/2026`. Returns a test on a row's day, or null.
 */
export function dateQuery(query: string): ((day: string) => boolean) | null {
  const q = query.trim().toLowerCase().replace(/,/g, ' ').replace(/\s+/g, ' ');
  let m = /^(\d{4})-(\d{2})(?:-(\d{2}))?$/.exec(q);
  if (m) {
    const prefix = m[3] ? `${m[1]}-${m[2]}-${m[3]}` : `${m[1]}-${m[2]}-`;
    return day => day.startsWith(prefix);
  }
  m = /^(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?$/.exec(q);
  if (m) return monthDay(Number(m[1]), Number(m[2]), m[3]);
  m = /^([a-z]{3,9})\.? (\d{1,2})(?:st|nd|rd|th)?(?: (\d{4}))?$/.exec(q) ?? null;
  const month = (word: string) => MONTHS.findIndex(name => name.startsWith(word)) + 1;
  if (m && month(m[1])) return monthDay(month(m[1]), Number(m[2]), m[3]);
  m = /^(\d{1,2}) ([a-z]{3,9})(?: (\d{4}))?$/.exec(q);
  if (m && month(m[2])) return monthDay(month(m[2]), Number(m[1]), m[3]);
  m = /^([a-z]{3,9}) (\d{4})$/.exec(q);
  if (m && month(m[1])) {
    const prefix = `${m[2]}-${String(month(m[1])).padStart(2, '0')}-`;
    return day => day.startsWith(prefix);
  }
  return null;
}

function monthDay(month: number, day: number, year?: string): ((d: string) => boolean) | null {
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const md = `-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  const y = year ? (year.length === 2 ? `20${year}` : year) : null;
  return d => d.endsWith(md) && (!y || d.startsWith(y));
}

/** `roll 245`, `roll no. 245`, `rc 245`. A bare number is matched too, below. */
const ROLL_QUERY = /^(?:roll(?: ?call)?|rc)(?: no\.?| #| number)? ?(\d+)$/i;

/**
 * Votes matching a query: a date, a roll call number, or a bill — by title,
 * id or nickname, matched exactly as the finder matches bills.
 *
 * @param rows - Every vote
 * @param bills - The finder's bill rows
 * @param query - What the reader typed
 * @returns Matching rows, in list order; every row for an empty query
 */
export function searchVotes(rows: VoteListRow[], bills: BillRow[], query: string): VoteListRow[] {
  const q = query.trim();
  if (!q) return rows;

  const onDay = dateQuery(q);
  if (onDay) return rows.filter(row => onDay(row.d));

  const roll = ROLL_QUERY.exec(q);
  if (roll) return rows.filter(row => row.r === Number(roll[1]));

  const matched = new Set<string>();
  if (normalise(q).length >= 2 || /^\d+$/.test(q)) {
    const { buckets } = searchBills(bills, q);
    // "hr 1" means H.R. 1, not every bill whose number starts with 1 — when
    // the query names a bill exactly, that bill is the answer.
    const exact = /\D/.test(q) ? buckets['exact-id'] : [];
    const lists = exact.length ? [exact] : (Object.values(buckets) as BillRow[][]);
    for (const list of lists) for (const bill of list) matched.add(bill.i);
  }
  // A bare number is a roll call as well as a bill number.
  const bare = /^\d+$/.test(q) ? Number(q) : null;
  return rows.filter(row => matched.has(row.b) || (bare != null && row.r === bare));
}

/** One member on one vote, as the panel shows them. */
export type PanelEntry = {
  b: string;
  last: string;
  full: string;
  p: string;
  s: string;
  d?: number;
  cast: string;
};

/** "D-NY". */
export function partyState(entry: Pick<PanelEntry, 'p' | 's'>): string {
  return `${entry.p || '?'}-${entry.s || '??'}`;
}

/**
 * Casts joined to names, sorted by surname. A member missing from
 * `members.json` is still listed, by bioguide id, so a count never loses one.
 */
export function panelEntries(casts: Array<[string, string]>, members: Record<string, VoteMember>): PanelEntry[] {
  return casts
    .map(([b, cast]): PanelEntry => {
      const m = members[b];
      if (!m) return { b, last: b, full: b, p: '', s: '', cast };
      const entry: PanelEntry = { b, last: m[0], full: m[1], p: m[2], s: m[3], cast };
      if (m[4] != null) entry.d = m[4];
      return entry;
    })
    .sort((a, b) => a.last.localeCompare(b.last) || a.full.localeCompare(b.full) || a.b.localeCompare(b.b));
}

/** The order casts are shown in. */
export const CAST_ORDER = ['Yea', 'Nay', 'Present', 'Not Voting'] as const;

/** Entries by cast, in {@link CAST_ORDER}, empty casts left out; each sorted by party then surname. */
export function byCast(entries: PanelEntry[]): Array<{ cast: string; entries: PanelEntry[] }> {
  return CAST_ORDER
    .map(cast => ({
      cast,
      entries: entries.filter(e => e.cast === cast).sort((a, b) => a.p.localeCompare(b.p) || a.last.localeCompare(b.last)),
    }))
    .filter(group => group.entries.length > 0);
}

/** Entries by state, A–Z by code. */
export function byState(entries: PanelEntry[]): Array<{ state: string; entries: PanelEntry[] }> {
  const map = new Map<string, PanelEntry[]>();
  for (const e of entries) map.set(e.s, [...(map.get(e.s) ?? []), e]);
  return [...map].sort(([a], [b]) => a.localeCompare(b)).map(([state, list]) => ({
    state,
    entries: list.sort((a, b) => (a.d ?? 0) - (b.d ?? 0) || a.last.localeCompare(b.last)),
  }));
}

/**
 * Entries by party, largest first, each split by cast — with the members who
 * voted against most of their party picked out, since that is usually what a
 * reader opens a party-line vote to find.
 */
export function byParty(entries: PanelEntry[]): Array<{
  party: string;
  majority: string | null;
  casts: Array<{ cast: string; entries: PanelEntry[] }>;
  against: PanelEntry[];
}> {
  const map = new Map<string, PanelEntry[]>();
  for (const e of entries) map.set(e.p, [...(map.get(e.p) ?? []), e]);
  return [...map]
    .sort(([pa, a], [pb, b]) => b.length - a.length || pa.localeCompare(pb))
    .map(([party, list]) => {
      const casts = byCast(list);
      const yea = list.filter(e => e.cast === 'Yea').length;
      const nay = list.filter(e => e.cast === 'Nay').length;
      const majority = yea > nay ? 'Yea' : nay > yea ? 'Nay' : null;
      const minority = majority === 'Yea' ? 'Nay' : majority === 'Nay' ? 'Yea' : null;
      return { party, majority, casts, against: minority ? list.filter(e => e.cast === minority) : [] };
    });
}

/** States present on a vote, A–Z — the panel's chips. */
export function statesOn(entries: PanelEntry[]): string[] {
  return [...new Set(entries.map(e => e.s).filter(Boolean))].sort();
}

/** The reader's saved members: a state, and members pinned one by one. */
export type MyMembers = { state?: string; members: string[] };

/** Whether an entry is one of the reader's members. */
export function isMine(entry: Pick<PanelEntry, 'b' | 's'>, mine: MyMembers): boolean {
  return mine.members.includes(entry.b) || (mine.state != null && entry.s === mine.state);
}

/** Parse what `localStorage` holds; anything unreadable is no saved members. */
export function parseMyMembers(raw: string | null | undefined): MyMembers {
  try {
    const value = JSON.parse(raw ?? '') as { state?: unknown; members?: unknown };
    const members = Array.isArray(value.members) ? value.members.filter((m): m is string => typeof m === 'string') : [];
    const state = typeof value.state === 'string' && /^[A-Z]{2}$/.test(value.state) ? value.state : undefined;
    return state ? { state, members } : { members };
  } catch {
    return { members: [] };
  }
}
