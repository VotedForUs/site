/**
 * What the changelog pages show, worked out from the daily update records in
 * `src/data/changelog/`: the order of the updates, what each one changed in a
 * reader's words, and the rows for each bill and member it names.
 *
 * Nothing here reads a collection or the disk. The pages hand in the entries
 * and the lookups, so every rule can be tested on plain data.
 */
import type { BillRow, MemberRow } from './finderMatch/index.js';
import { formatLegislationIdentifier } from './billLegislationFormat.js';
import { billPath } from './voteLinks.js';

/** A bill as a changelog lists it: a bare id, or a row carrying its title. */
export type ChangelogBillRef = string | { id: string; title?: string };

/** One update record, as stored. */
export type ChangelogData = {
  date: string;
  runId: string;
  legislators: { added: string[]; updated: string[]; removed: string[] };
  bills: {
    added: ChangelogBillRef[];
    updated: ChangelogBillRef[];
    newLaws: ChangelogBillRef[];
    withNewVotes: ChangelogBillRef[];
  };
};

export type ChangelogEntry = { id: string; data: ChangelogData };

type Side = 'bills' | 'legislators';

type ChangeKind = {
  side: Side;
  key: string;
  /** Count wording: "1 new law", "3 new laws". */
  one: string;
  many: string;
  /** The heading over this kind's rows on an update's page. */
  group: string;
};

/**
 * Every kind of change, most newsworthy first. The order is the order of the
 * summary line and of the groups on an update's page: a bill becoming law
 * matters more than a member's office address changing.
 */
export const CHANGE_KINDS: readonly ChangeKind[] = [
  { side: 'bills', key: 'newLaws', one: 'new law', many: 'new laws', group: 'became law' },
  { side: 'bills', key: 'withNewVotes', one: 'bill with new votes', many: 'bills with new votes', group: 'new recorded votes' },
  { side: 'bills', key: 'added', one: 'newly voted-on bill', many: 'newly voted-on bills', group: 'first recorded vote' },
  { side: 'legislators', key: 'added', one: 'member added', many: 'members added', group: 'members added' },
  { side: 'legislators', key: 'removed', one: 'member removed', many: 'members removed', group: 'members removed' },
  { side: 'bills', key: 'updated', one: 'bill updated', many: 'bills updated', group: 'bills updated' },
  { side: 'legislators', key: 'updated', one: 'member updated', many: 'members updated', group: 'members updated' },
];

export type ChangeGroup = { side: Side; key: string; label: string; ids: string[] };

/** `119-hr-1` and `119-HR-1` are one bill. */
export function normalizeBillId(id: string): string {
  const match = /^(\d+)-([A-Za-z]+)-(.+)$/.exec(id);
  return match ? `${match[1]}-${match[2].toUpperCase()}-${match[3]}` : id;
}

/** The id of a bill reference, and the title it carried if it carried one. */
export function parseBillRef(ref: ChangelogBillRef): { id: string; title?: string } {
  return typeof ref === 'string' ? { id: normalizeBillId(ref) } : { id: normalizeBillId(ref.id), title: ref.title };
}

function idsOf(data: ChangelogData, kind: ChangeKind): string[] {
  if (kind.side === 'legislators') return data.legislators[kind.key as keyof ChangelogData['legislators']] ?? [];
  return (data.bills[kind.key as keyof ChangelogData['bills']] ?? []).map(ref => parseBillRef(ref).id);
}

/** The kinds of change one update made, in {@link CHANGE_KINDS} order, empty kinds left out. */
export function changeGroups(data: ChangelogData): ChangeGroup[] {
  return CHANGE_KINDS
    .map(kind => ({ side: kind.side, key: kind.key, label: kind.group, ids: idsOf(data, kind) }))
    .filter(group => group.ids.length > 0);
}

/** How many things one update changed, counting a bill once per kind it appears under. */
export function changeTotal(data: ChangelogData): number {
  return changeGroups(data).reduce((sum, group) => sum + group.ids.length, 0);
}

/** "2 new laws · 11 bills updated", or "no changes". */
export function summaryLine(data: ChangelogData): string {
  const parts = CHANGE_KINDS
    .map(kind => {
      const count = idsOf(data, kind).length;
      return count > 0 ? `${count} ${count === 1 ? kind.one : kind.many}` : '';
    })
    .filter(Boolean);
  return parts.length > 0 ? parts.join(' · ') : 'no changes';
}

/** Run ids are GitHub Actions run numbers: compare them as numbers, not text. */
function compareRunIds(a: string, b: string): number {
  return a.length - b.length || a.localeCompare(b);
}

/** Newest first: by date, then by run within a date. */
export function orderEntries<T extends ChangelogEntry>(entries: T[]): T[] {
  return [...entries].sort((a, b) => b.data.date.localeCompare(a.data.date) || compareRunIds(b.data.runId, a.data.runId));
}

/**
 * Which update of its day each entry was, for days that had more than one.
 * A day with a single update has no number: it does not need telling apart.
 *
 * @returns entry id → `{ n, of }`, counting from the day's first run
 */
export function updateNumbers(entries: ChangelogEntry[]): Map<string, { n: number; of: number }> {
  const byDate = new Map<string, ChangelogEntry[]>();
  for (const entry of entries) {
    const day = byDate.get(entry.data.date);
    if (day) day.push(entry);
    else byDate.set(entry.data.date, [entry]);
  }
  const numbers = new Map<string, { n: number; of: number }>();
  for (const day of byDate.values()) {
    if (day.length < 2) continue;
    day.sort((a, b) => compareRunIds(a.data.runId, b.data.runId))
      .forEach((entry, i) => numbers.set(entry.id, { n: i + 1, of: day.length }));
  }
  return numbers;
}

const month = new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const shortDay = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });

/** "Dec 2" — the date in a row's lead, where the month heading gives the year. */
export function shortDate(date: string): string {
  const parsed = new Date(date);
  return Number.isNaN(parsed.getTime()) ? date : shortDay.format(parsed);
}

export type MonthGroup<T> = { key: string; label: string; entries: T[] };

/** Consecutive entries of one month, as one group. Order is kept. */
export function groupByMonth<T extends ChangelogEntry>(entries: T[]): MonthGroup<T>[] {
  const groups: MonthGroup<T>[] = [];
  for (const entry of entries) {
    const key = entry.data.date.slice(0, 7);
    const last = groups[groups.length - 1];
    if (last?.key === key) {
      last.entries.push(entry);
      continue;
    }
    const parsed = new Date(`${key}-01`);
    groups.push({ key, label: Number.isNaN(parsed.getTime()) ? key : month.format(parsed), entries: [entry] });
  }
  return groups;
}

/**
 * A bill an update names, as this site can show it today:
 * - `indexed` — in the finder, so it gets the finder's row
 * - `page` — still has a page here but no recorded vote to list it by
 * - `gone` — no longer on the site; named, not linked, so it cannot 404
 */
export type ResolvedBill =
  | { kind: 'indexed'; row: BillRow }
  | { kind: 'page'; id: string; identifier: string; title: string; href: string }
  | { kind: 'gone'; id: string; identifier: string; title?: string };

/**
 * @param bills - The finder's bill rows, by id
 * @param pages - Titles of every bill that has a page, by id
 */
export function resolveBill(
  ref: ChangelogBillRef,
  bills: Map<string, BillRow>,
  pages: Map<string, string>,
  base = '/',
): ResolvedBill {
  const { id, title } = parseBillRef(ref);
  const row = bills.get(id);
  if (row) return { kind: 'indexed', row };
  const match = /^(\d+)-([A-Z]+)-(.+)$/.exec(id);
  const identifier = match ? formatLegislationIdentifier(match[2], match[3]) : id;
  const pageTitle = pages.get(id);
  if (match && pageTitle !== undefined) {
    return { kind: 'page', id, identifier, title: pageTitle || title || identifier, href: billPath(match[1], match[2], match[3], base) };
  }
  return { kind: 'gone', id, identifier, title };
}

/** A member an update names: the finder's row, or just the id when the finder does not hold them. */
export function resolveMember(id: string, members: Map<string, MemberRow>): MemberRow | { b: string; missing: true } {
  return members.get(id) ?? { b: id, missing: true };
}
