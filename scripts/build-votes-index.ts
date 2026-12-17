/**
 * @file build-votes-index.ts
 * @description Writes the votes list's files, `public/votes/index.json` and
 * `public/votes/weeks/{n}.json`. Shapes and readers: `src/utils/votesList.ts`.
 *
 * Runs before `astro build` (from `npm run finder:index`). It reshapes the
 * files `vfu votes-sync` wrote, through `src/utils/votesData.ts`, and decides
 * nothing: every vote on a bill is listed, with the official counts.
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
import type { LegislatorFile, VoteFile } from '@votedforus/votes/types';
import { getEditorialVoteAction } from '../src/utils/editorial.js';
import { memberCastsForDisplay } from '../src/utils/memberCastsForDisplay.js';
import { isFinalChamberVote, loadVotesData, voteDay, type VotesData } from '../src/utils/votesData.js';
import {
  DAYS_PER_WEEK,
  castCode,
  comparePartyLetters,
  type PartySplit,
  type VoteListRow,
  type VoteMember,
  type VoteTally,
  type VoteWeek,
} from '../src/utils/votesList.js';

export { DAYS_PER_WEEK };

/**
 * Gzipped size the index may reach; it loads with the page. The full 119th
 * Congress (2,895 votes, 1,191 roll calls) came to 66 KB in December 2026.
 */
export const VOTES_INDEX_BUDGET_GZIP_BYTES = 80 * 1024;

/** Gzipped size any one week file may reach. */
export const VOTES_WEEK_BUDGET_GZIP_BYTES = 32 * 1024;

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT_DIR = path.join(REPO_ROOT, 'public', 'votes');

export class VotesIndexError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'VotesIndexError';
  }
}

/** A party code as the list shows it: its first letter, upper case. */
const partyLetter = (code: string): string => code.trim().charAt(0).toUpperCase();

/** The official totals, in list order: affirmative, negative, present, not voting. */
export function tallyOf(vote: Extract<VoteFile, { kind: 'roll-call' }>): VoteTally {
  const c = vote.officialCounts;
  return [c.affirmative, c.negative, c.present, c.notVoting];
}

/**
 * Affirmative and negative by party, in D, R, I order; parties with neither
 * are left out.
 */
export function partySplitOf(vote: Extract<VoteFile, { kind: 'roll-call' }>): PartySplit | undefined {
  const byParty = new Map<string, [number, number]>();
  for (const [code, counts] of Object.entries(vote.partyCounts.parties)) {
    const letter = partyLetter(code);
    if (!letter) continue;
    const pair = byParty.get(letter) ?? [0, 0];
    pair[0] += counts.affirmative;
    pair[1] += counts.negative;
    byParty.set(letter, pair);
  }
  const split: PartySplit = [...byParty]
    .map(([party, [yea, nay]]): [string, number, number] => [party, yea, nay])
    .filter(([, yea, nay]) => yea + nay > 0)
    .sort((a, b) => comparePartyLetters(a[0], b[0]));
  return split.length ? split : undefined;
}

/**
 * One member as the panel and its vote card name them: surname, full name,
 * party, state, and district and portrait where there are any. A portrait is
 * the one `copy-portraits` serves, which is the one the legislator file names.
 */
export function toVoteMember(leg: LegislatorFile): VoteMember {
  const member: VoteMember = [leg.lastName, leg.displayName, partyLetter(leg.party), leg.state.toUpperCase()];
  const district = leg.chamber === 'house' && typeof leg.district === 'number' ? leg.district : null;
  if (leg.portrait.file) member.push(district, 1);
  else if (district != null) member.push(district);
  return member;
}

function newestFirst(a: VoteListRow, b: VoteListRow): number {
  if (a.d !== b.d) return a.d < b.d ? 1 : -1;
  const ta = a.t ?? '';
  const tb = b.t ?? '';
  if (ta !== tb) return ta < tb ? 1 : -1;
  return (b.r ?? 0) - (a.r ?? 0) || b.i.localeCompare(a.i);
}

/**
 * One row per vote, newest first, with each row's week; and the positions the
 * week files are built from: a roll call's casts as recorded, and on a voice or
 * unanimous-consent vote a Yea by consent for every voting member seated that
 * day (see `memberCastsForDisplay`), so the panel can list them and link each
 * member's vote.
 */
export function toVotesList(data: VotesData): { rows: VoteListRow[]; casts: Map<string, Record<string, string>> } {
  const rows: VoteListRow[] = [];
  const casts = new Map<string, Record<string, string>>();

  for (const vote of data.votes) {
    const billId = data.billOfVote.get(vote.id);
    if (!billId) throw new VotesIndexError(`${vote.id}: not a vote on a bill`);
    const d = voteDay(vote);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) throw new VotesIndexError(`${vote.id}: no date`);

    const row: VoteListRow = {
      i: vote.id,
      b: billId,
      c: vote.chamber === 'senate' ? 'senate' : 'house',
      q: getEditorialVoteAction(vote.id) ?? (vote.kind === 'roll-call' ? vote.question : vote.actionText),
      s: vote.outcome,
      d,
      w: 0,
    };
    if (isFinalChamberVote(data.bills.get(billId), vote)) row.f = 1;
    if (vote.kind === 'roll-call') {
      row.r = vote.rollNumber;
      if (vote.date.includes('T')) row.t = vote.date;
      row.y = tallyOf(vote);
      const split = partySplitOf(vote);
      if (split) row.p = split;
      const roll: Record<string, string> = {};
      for (const [cast, ids] of Object.entries(vote.positions)) for (const id of ids) roll[id] = cast;
      casts.set(vote.id, roll);
    } else {
      row.k = vote.kind;
      casts.set(vote.id, memberCastsForDisplay(data, vote));
    }
    rows.push(row);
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
 * Each week's positions: the chamber rosters of everyone on a roll that week,
 * and one cast code per roster member per vote.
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

export type VotesIndexReport = {
  votes: number;
  rollCalls: number;
  weeks: number;
  indexBytes: number;
  indexGzip: number;
  firstWeekGzip: number;
  largestWeekGzip: number;
  membersGzip: number;
};

/**
 * Write `index.json`, `members.json` and `weeks/*.json`.
 *
 * @throws VotesIndexError when a file is over its budget, or a vote cannot be listed
 */
export function writeVotesIndex(options: {
  data?: VotesData;
  outDir?: string;
  indexBudget?: number;
  weekBudget?: number;
} = {}): VotesIndexReport {
  const data = options.data ?? loadVotesData();
  const outDir = options.outDir ?? OUT_DIR;
  const { rows, casts } = toVotesList(data);
  const weeks = toVoteWeeks(rows, casts);
  // Only members on some roll: the panel never names anyone else.
  const onRolls = new Set<string>();
  for (const roll of casts.values()) for (const id of Object.keys(roll)) onRolls.add(id);
  const members: Record<string, VoteMember> = {};
  for (const id of [...onRolls].sort()) {
    const leg = data.legislators.get(id);
    if (!leg) throw new VotesIndexError(`${id} is on a roll but has no legislator file`);
    members[id] = toVoteMember(leg);
  }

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
    rollCalls: rows.filter(r => !r.k).length,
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
