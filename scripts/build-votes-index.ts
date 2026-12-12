/**
 * @file build-votes-index.ts
 * @description Writes the votes list's files, `public/votes/index.json` and
 * `public/votes/weeks/{n}.json`. Shapes and readers: `src/utils/votesList.ts`.
 *
 * Runs before `astro build` (from `npm run finder:index`), so like the finder
 * index it reads `src/data/**` off disk. It reshapes what `@votedforus/votes`
 * wrote and decides nothing: every recorded vote is listed.
 *
 * - `index.json` — one row per vote, newest first. Loaded with the page; the
 *   search reads every row.
 * - `members.json` — surname, name, party, state (and district) of everyone
 *   on a roll, so the panel can name them.
 * - `weeks/{n}.json` — member positions for week `n`, where a week is seven
 *   voting days (days with at least one vote) and week 0 is the newest. Loaded
 *   up front with each week the page shows.
 *
 * ```bash
 * npm run votes:index
 * ```
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import { gzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { readBills, type RawBill, type RawRecordedVote } from './build-finder-index.js';
import { getEditorialVoteAction } from '../src/utils/editorial.js';
import { billHasFinalDisposition, finalChamberVoteFlags } from '../src/utils/finalChamberVote.js';
import { displayName, normalizeLegislatorForCollection } from '../src/utils/normalizeLegislatorForCollection.js';
import {
  DAYS_PER_WEEK,
  castCode,
  comparePartyLetters,
  type PartySplit,
  type VoteListKind,
  type VoteListRow,
  type VoteMember,
  type VoteTally,
  type VoteWeek,
} from '../src/utils/votesList.js';

export { DAYS_PER_WEEK };

/** `index.json` gzipped: the whole list ships with the page. */
export const VOTES_INDEX_BUDGET_GZIP_BYTES = 48 * 1024;

/** The largest week file gzipped: each shown week loads up front. */
export const VOTES_WEEK_BUDGET_GZIP_BYTES = 32 * 1024;

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA_DIR = path.join(REPO_ROOT, 'src', 'data');
const OUT_DIR = path.join(REPO_ROOT, 'public', 'votes');

/** The tally fields a recorded vote may carry, beside the base shape. */
type TalliedVote = RawRecordedVote & {
  senateCount?: { yeas?: number | string; nays?: number | string; present?: number | string; absent?: number | string };
  votePartyTotal?: Array<{
    voteParty?: string;
    yeaTotal?: number;
    nayTotal?: number;
    presentTotal?: number;
    notVotingTotal?: number;
  }>;
};

/** Thrown when the votes index cannot be built as specified. */
export class VotesIndexError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'VotesIndexError';
  }
}

const num = (value: unknown): number => Number(value) || 0;

/** UC and voice votes have no per-member roll. */
function listKind(rv: RawRecordedVote): VoteListKind | undefined {
  if (rv.recordType === 'unanimous-consent' || rv.recordType === 'voice') return rv.recordType;
  return undefined;
}

/**
 * Yea, nay, present, not voting — the official count where the data has one,
 * the roll itself where it does not. Senate count first, then House party
 * totals, the order `formatVoteForAgainst` reads them in.
 *
 * @param rv - A roll-call vote
 * @returns The tally
 */
export function tallyOf(rv: TalliedVote): VoteTally {
  const sc = rv.senateCount;
  if (sc && (sc.yeas != null || sc.nays != null)) {
    return [num(sc.yeas), num(sc.nays), num(sc.present), num(sc.absent)];
  }
  if (rv.votePartyTotal?.length) {
    const t: VoteTally = [0, 0, 0, 0];
    for (const p of rv.votePartyTotal) {
      t[0] += num(p.yeaTotal);
      t[1] += num(p.nayTotal);
      t[2] += num(p.presentTotal);
      t[3] += num(p.notVotingTotal);
    }
    return t;
  }
  const t: VoteTally = [0, 0, 0, 0];
  for (const cast of Object.values(rv.votes ?? {})) {
    const code = castCode(cast);
    if (code === 'Y') t[0]++;
    else if (code === 'N') t[1]++;
    else if (code === 'P') t[2]++;
    else if (code === 'V') t[3]++;
  }
  return t;
}

/**
 * Yea and nay per party, in the fixed D, R, I order. The House carries official
 * party totals; elsewhere they are counted off the roll with each member's
 * party, and a member with no known party is left out of the split (the tally
 * still counts them).
 *
 * @param rv - A roll-call vote
 * @param parties - Bioguide id → party letter
 * @returns The split, or undefined when nothing could be attributed
 */
export function partySplitOf(rv: TalliedVote, parties: ReadonlyMap<string, string>): PartySplit | undefined {
  const byParty = new Map<string, [number, number]>();
  if (rv.votePartyTotal?.length) {
    for (const p of rv.votePartyTotal) {
      const party = (p.voteParty ?? '').trim().charAt(0).toUpperCase();
      if (!party) continue;
      byParty.set(party, [num(p.yeaTotal), num(p.nayTotal)]);
    }
  } else {
    for (const [bioguideId, cast] of Object.entries(rv.votes ?? {})) {
      const party = parties.get(bioguideId);
      const code = castCode(cast);
      if (!party || (code !== 'Y' && code !== 'N')) continue;
      const pair = byParty.get(party) ?? [0, 0];
      pair[code === 'Y' ? 0 : 1]++;
      byParty.set(party, pair);
    }
  }
  const split: PartySplit = [...byParty]
    .map(([party, [yea, nay]]): [string, number, number] => [party, yea, nay])
    .filter(([, yea, nay]) => yea + nay > 0)
    .sort((a, b) => comparePartyLetters(a[0], b[0]));
  return split.length ? split : undefined;
}

/**
 * Everyone who appears on a roll, as the panel names them: surname, full
 * name, party letter, state, and district for a representative.
 *
 * @param dataDir - `src/data`
 * @returns Bioguide id → member
 */
export function readVoteMembers(dataDir = DATA_DIR): Record<string, VoteMember> {
  const members: Record<string, VoteMember> = {};
  const dir = path.join(dataDir, 'legislators');
  if (!fs.existsSync(dir)) return members;
  for (const file of fs.readdirSync(dir).filter(f => f.endsWith('.json')).sort()) {
    const fromFile = path.basename(file, '.json');
    const raw = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8')) as Record<string, unknown>;
    const leg = normalizeLegislatorForCollection(raw, fromFile);
    const full = displayName(raw).trim();
    const nameField = raw.name as { last?: unknown } | undefined;
    const last = typeof raw.lastName === 'string' && raw.lastName.trim()
      ? raw.lastName.trim()
      : typeof nameField?.last === 'string' && nameField.last.trim()
        ? nameField.last.trim()
        : full.split(' ').pop() ?? fromFile;
    const party = typeof leg.party === 'string' ? leg.party.trim().charAt(0).toUpperCase() : '';
    const state = typeof leg.state === 'string' ? leg.state.toUpperCase() : '';
    const member: VoteMember = [last, full || last, party, state];
    if (leg.type === 'rep' && typeof leg.district === 'number') member.push(leg.district);
    members[fromFile] = member;
  }
  return members;
}

/** Bioguide id → party letter, for party splits the data does not carry. */
export function partiesOf(members: Record<string, VoteMember>): Map<string, string> {
  return new Map(Object.entries(members).filter(([, m]) => m[2]).map(([id, m]) => [id, m[2]]));
}

/** Newest first: by day, then time (a timed vote before an untimed one), then roll. */
function newestFirst(a: VoteListRow, b: VoteListRow): number {
  if (a.d !== b.d) return a.d < b.d ? 1 : -1;
  const ta = a.t ?? '';
  const tb = b.t ?? '';
  if (ta !== tb) return ta < tb ? 1 : -1;
  return (b.r ?? 0) - (a.r ?? 0) || b.i.localeCompare(a.i);
}

/**
 * Every vote as a list row, newest first, plus each roll call's casts.
 *
 * @param bills - Raw bill files
 * @param parties - Bioguide id → party letter, for splits the data does not carry
 * @returns Rows (with `w` set) and casts by vote id
 */
export function toVotesList(
  bills: RawBill[],
  parties: ReadonlyMap<string, string> = new Map(),
): { rows: VoteListRow[]; casts: Map<string, Record<string, string>> } {
  const rows: VoteListRow[] = [];
  const casts = new Map<string, Record<string, string>>();

  for (const bill of bills) {
    const billId = bill.id ?? `${bill.congress}-${String(bill.type).toUpperCase()}-${bill.number}`;
    const entries: Array<{ rv: TalliedVote; actionDate?: string; actionText?: string }> = [];
    for (const action of bill.actions?.actions ?? []) {
      for (const rv of action.recordedVotes ?? []) entries.push({ rv, actionDate: action.actionDate, actionText: action.text });
    }
    // The order the vote page's loader marks final chamber votes in.
    const when = (e: (typeof entries)[number]) => new Date(e.rv.date || e.actionDate || 0).getTime();
    entries.sort((a, b) => when(a) - when(b));
    const finals = finalChamberVoteFlags(
      billHasFinalDisposition(bill as Parameters<typeof billHasFinalDisposition>[0]),
      entries.map(e => e.rv.chamber),
    );

    entries.forEach(({ rv, actionDate, actionText }, n) => {
      if (!rv.id) throw new VotesIndexError(`${billId}: a recorded vote has no id`);
      // The finder's votes.json lists a vote under its action date; so does this.
      const d = (actionDate ?? rv.date ?? '').slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) throw new VotesIndexError(`${rv.id}: no date`);

      const kind = listKind(rv);
      const row: VoteListRow = {
        i: rv.id,
        b: billId,
        c: String(rv.chamber).toLowerCase() === 'senate' ? 'senate' : 'house',
        q: getEditorialVoteAction(rv.id) ?? rv.question ?? actionText ?? 'Recorded vote',
        d,
        w: 0,
      };
      // A vote with no roll call carries roll 0, which names nothing.
      if (rv.rollNumber) row.r = rv.rollNumber;
      if (rv.result) row.s = rv.result;
      if (rv.date?.includes('T')) row.t = rv.date;
      if (kind) row.k = kind;
      if (finals[n]) row.f = 1;
      if (!kind && Object.keys(rv.votes ?? {}).length) {
        row.y = tallyOf(rv);
        const split = partySplitOf(rv, parties);
        if (split) row.p = split;
        casts.set(rv.id, rv.votes as Record<string, string>);
      }
      rows.push(row);
    });
  }

  rows.sort(newestFirst);
  const days: string[] = [];
  for (const row of rows) {
    if (days[days.length - 1] !== row.d) days.push(row.d);
    row.w = Math.floor((days.length - 1) / DAYS_PER_WEEK);
  }
  return { rows, casts };
}

/**
 * The week files: per chamber, a roster of everyone on a roll that week, and
 * one cast string per roll call aligned to it.
 *
 * @param rows - List rows with `w` set
 * @param casts - Casts by vote id
 * @returns One file body per week, week 0 first
 */
export function toVoteWeeks(rows: VoteListRow[], casts: ReadonlyMap<string, Record<string, string>>): VoteWeek[] {
  const weekCount = rows.length ? rows[rows.length - 1].w + 1 : 0;
  const weeks: VoteWeek[] = [];
  for (let w = 0; w < weekCount; w++) {
    const inWeek = rows.filter(r => r.w === w && casts.has(r.i));
    const roster = { house: new Set<string>(), senate: new Set<string>() };
    for (const row of inWeek) for (const id of Object.keys(casts.get(row.i) ?? {})) roster[row.c].add(id);
    const r = { house: [...roster.house].sort(), senate: [...roster.senate].sort() };
    const v: Record<string, string> = {};
    for (const row of inWeek) {
      const roll = casts.get(row.i) ?? {};
      v[row.i] = r[row.c].map(id => castCode(roll[id])).join('');
    }
    weeks.push({ r, v });
  }
  return weeks;
}

const kb = (n: number) => `${(n / 1024).toFixed(1)} KB`;

/** What one run wrote, and what it weighs. */
export type VotesIndexReport = {
  votes: number;
  rollCalls: number;
  weeks: number;
  indexBytes: number;
  indexGzip: number;
  /** Week 0 gzipped — what the first screen loads beside the index. */
  firstWeekGzip: number;
  largestWeekGzip: number;
  /** `members.json` gzipped — loaded with the page, beside the first week. */
  membersGzip: number;
};

/**
 * Write `index.json` and the week files.
 *
 * @param options.dataDir - `src/data`
 * @param options.outDir - `public/votes`
 * @param options.indexBudget - Gzipped ceiling for `index.json`
 * @param options.weekBudget - Gzipped ceiling for any one week file
 * @returns What was written and its sizes
 * @throws VotesIndexError when a budget is exceeded — after writing, so the files can be inspected
 */
export function writeVotesIndex(options: {
  dataDir?: string;
  outDir?: string;
  indexBudget?: number;
  weekBudget?: number;
} = {}): VotesIndexReport {
  const dataDir = options.dataDir ?? DATA_DIR;
  const outDir = options.outDir ?? OUT_DIR;
  const voteMembers = readVoteMembers(dataDir);
  const { rows, casts } = toVotesList(readBills(dataDir), partiesOf(voteMembers));
  const weeks = toVoteWeeks(rows, casts);
  // Only members on some roll: the panel never names anyone else.
  const onRolls = new Set<string>();
  for (const roll of casts.values()) for (const id of Object.keys(roll)) onRolls.add(id);
  const members = Object.fromEntries(Object.entries(voteMembers).filter(([id]) => onRolls.has(id)));

  fs.mkdirSync(outDir, { recursive: true });
  const indexJson = JSON.stringify(rows);
  fs.writeFileSync(path.join(outDir, 'index.json'), indexJson);
  const membersJson = JSON.stringify(members);
  fs.writeFileSync(path.join(outDir, 'members.json'), membersJson);

  const weeksDir = path.join(outDir, 'weeks');
  fs.rmSync(weeksDir, { recursive: true, force: true });
  fs.mkdirSync(weeksDir, { recursive: true });
  const weekGzips = weeks.map((week, w) => {
    const json = JSON.stringify(week);
    fs.writeFileSync(path.join(weeksDir, `${w}.json`), json);
    return gzipSync(json).length;
  });

  const report: VotesIndexReport = {
    votes: rows.length,
    rollCalls: casts.size,
    weeks: weeks.length,
    indexBytes: Buffer.byteLength(indexJson),
    indexGzip: gzipSync(indexJson).length,
    firstWeekGzip: weekGzips[0] ?? 0,
    largestWeekGzip: Math.max(0, ...weekGzips),
    membersGzip: gzipSync(membersJson).length,
  };

  const indexBudget = options.indexBudget ?? VOTES_INDEX_BUDGET_GZIP_BYTES;
  const weekBudget = options.weekBudget ?? VOTES_WEEK_BUDGET_GZIP_BYTES;
  if (report.indexGzip > indexBudget) {
    throw new VotesIndexError(`votes index is ${kb(report.indexGzip)} gzipped, over the ${kb(indexBudget)} budget`);
  }
  if (report.largestWeekGzip > weekBudget) {
    throw new VotesIndexError(`a week file is ${kb(report.largestWeekGzip)} gzipped, over the ${kb(weekBudget)} budget`);
  }
  return report;
}

/** The lines the build prints. */
export function formatVotesReport(report: VotesIndexReport): string {
  return [
    `votes index: index.json — ${report.votes} votes (${report.rollCalls} roll calls), ${kb(report.indexBytes)}` +
      ` (${kb(report.indexGzip)} gzipped), budget ${kb(VOTES_INDEX_BUDGET_GZIP_BYTES)}`,
    `votes index: ${report.weeks} week files, first ${kb(report.firstWeekGzip)}, largest ${kb(report.largestWeekGzip)}` +
      ` gzipped, budget ${kb(VOTES_WEEK_BUDGET_GZIP_BYTES)}`,
    `votes index: members.json — ${kb(report.membersGzip)} gzipped`,
  ].join('\n');
}

if (process.argv[1] && import.meta.url === `file://${process.argv[1]}`) {
  try {
    console.log(formatVotesReport(writeVotesIndex()));
  } catch (err: unknown) {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  }
}
