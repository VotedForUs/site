/**
 * @file build-finder-index.ts
 * @description Writes the finder's static index files:
 * `public/finder/members.json` and `public/finder/bills.json`, plus the
 * member drill-down's `votes.json` and `members/{bioguide}.json`.
 *
 * Runs from `npm run finder:index`, before `astro build`. It reads the files
 * `vfu votes-sync` wrote through `src/utils/votesData.ts`, and reuses the
 * site's display helpers so a row reads exactly like the page it links to.
 *
 * It reshapes what is on disk. It never decides what exists: every bill with
 * a vote, every member with a cast.
 *
 * Rows are keyed by single letters because every row ships to every reader who
 * touches the search field; `src/utils/finderMatch/README.md` documents the
 * shapes. Extraction that cannot be trusted throws: a plausible index that is
 * quietly wrong is worse than a failed build.
 *
 * ```bash
 * npm run finder:index      # write the files and report their size
 * ```
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import { gzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import type { BillFile, LegislatorFile } from '@votedforus/votes/types';
import { getBestBillTitle, getEditorialBillAliases, getOfficialBillTitle } from '../src/utils/billTitle.js';
import { formatLegislationIdentifier } from '../src/utils/billLegislationFormat.js';
import { extractCitations, normalise, type BillRow, type MemberRow } from '../src/utils/finderMatch/index.js';
import { getEditorialVoteAction } from '../src/utils/editorial.js';
import { heldHeadshots } from '../src/utils/headshot.js';
import { displayCast } from '../src/utils/memberCastsForDisplay.js';
import { castsOf, loadVotesData, memberCasts, voteDay, votesOnBill, type VotesData } from '../src/utils/votesData.js';

/**
 * Combined gzipped budget for both files. Over it, the fetch stops being free.
 * Sized for a whole Congress: the full 119th (1,953 bills with a vote, 556
 * members) came to 102 KB in December 2026.
 */
export const INDEX_BUDGET_GZIP_BYTES = 110 * 1024;

/**
 * What opening one member's record may cost: the shared vote index plus the
 * largest single member's casts. It is a fetch instead of a prerendered page,
 * so it has to stay smaller than the page would have been. The full 119th
 * Congress (2,895 votes) came to 65 KB in December 2026.
 */
export const DRILLDOWN_BUDGET_GZIP_BYTES = 80 * 1024;

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT_DIR = path.join(REPO_ROOT, 'public', 'finder');

export class FinderIndexError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'FinderIndexError';
  }
}

export type VoteRowKind = 'unanimous-consent' | 'voice';

/** One vote in the drill-down's shared index. */
export type VoteRow = {
  i: string;   // vote id: 119-h-2-123
  b: string;   // bill id: 119-hres-1175
  c: 'house' | 'senate';
  r?: number;  // roll number; absent on a vote with no roll call
  q: string;   // the question, editorial copy where one is authored
  x?: string;  // the bill's action this vote was taken at
  s: string;   // outcome: passed | rejected
  d: string;   // date
  k?: VoteRowKind;
};

/** A member's casts: `[index into votes.json, cast as shown]`. */
export type MemberCasts = Array<[number, string]>;

/** The bill action a vote was taken at, verbatim, from the bill's timeline. */
function actionTextOf(bill: BillFile | undefined, voteId: string): string | undefined {
  return bill?.timeline.find(e => e.voteIds.includes(voteId))?.text;
}

/**
 * The drill-down's vote index, and each member's casts pointing into it.
 */
export function toVoteIndex(data: VotesData): { votes: VoteRow[]; casts: Map<string, MemberCasts> } {
  const votes: VoteRow[] = [];
  const casts = new Map<string, MemberCasts>();
  for (const vote of data.votes) {
    const billId = data.billOfVote.get(vote.id);
    if (!billId) throw new FinderIndexError(`${vote.id}: not a vote on a bill`);
    const index = votes.length;
    const row: VoteRow = {
      i: vote.id,
      b: billId,
      c: vote.chamber === 'senate' ? 'senate' : 'house',
      q: getEditorialVoteAction(vote.id) ?? (vote.kind === 'roll-call' ? vote.question : vote.actionText),
      s: vote.outcome,
      d: voteDay(vote),
    };
    if (vote.kind === 'roll-call') row.r = vote.rollNumber;
    else row.k = vote.kind;
    // The action line under the title, when it says something the title does
    // not: a vote with no roll call is titled by its action text already.
    const x = actionTextOf(data.bills.get(billId), vote.id);
    if (x && x !== row.q) row.x = x;
    votes.push(row);
    for (const [bioguideId, cast] of castsOf(data, vote)) {
      const list = casts.get(bioguideId) ?? [];
      list.push([index, displayCast(cast)]);
      casts.set(bioguideId, list);
    }
  }
  return { votes, casts };
}

/** A bill as the finder lists it. */
export function toBillRow(data: VotesData, bill: BillFile): BillRow {
  const h = getBestBillTitle(bill);
  if (!h.trim()) throw new FinderIndexError(`${bill.id}: no display title`);
  const d = bill.latestAction?.actionDate ?? bill.timeline.at(-1)?.actionDate ?? bill.introducedDate;
  if (!d) throw new FinderIndexError(`${bill.id}: no action date`);
  return {
    i: bill.id,
    t: formatLegislationIdentifier(bill.type, String(bill.number)),
    n: bill.number,
    y: bill.type,
    h,
    cites: extractCitations(getOfficialBillTitle(bill)),
    a: getEditorialBillAliases(bill.id),
    s: bill.status,
    d: d.slice(0, 10),
    v: votesOnBill(data, bill.id).length,
  };
}

/** Names a member goes by that the display name does not contain, folded for matching. */
export function knownAs(leg: Pick<LegislatorFile, 'knownAs' | 'displayName'>): string {
  const shown = normalise(leg.displayName).split(' ');
  const extra: string[] = [];
  for (const name of leg.knownAs) {
    for (const word of normalise(name).split(' ')) {
      // An initial is not a name: "J." would match every J.
      if (word.length > 1 && !shown.includes(word) && !extra.includes(word)) extra.push(word);
    }
  }
  return extra.join(' ');
}

/** A member as the finder lists them, or null for a member with no cast. */
export function toMemberRow(leg: LegislatorFile, casts: number, hasHeadshot: boolean): MemberRow | null {
  if (casts <= 0) return null;
  const n = leg.displayName.trim();
  if (!n) throw new FinderIndexError(`${leg.bioguide}: no display name`);
  const state = leg.state.toUpperCase();
  if (!/^[A-Z]{2}$/.test(state)) throw new FinderIndexError(`${leg.bioguide}: state is "${leg.state}", not a two-letter code`);
  const p = leg.party.trim().charAt(0).toUpperCase();
  if (!p) throw new FinderIndexError(`${leg.bioguide}: no party`);

  const row: MemberRow = { b: leg.bioguide, n, s: state, p, c: leg.chamber === 'senate' ? 'senate' : 'house', v: casts };
  const known = knownAs(leg);
  if (known) row.k = known;
  if (leg.chamber === 'house' && typeof leg.district === 'number') row.d = leg.district;
  if (hasHeadshot) row.i = 1;
  if (!leg.current) row.f = 1;
  return row;
}

/**
 * The finder's two lists: bills newest action first, members by surname.
 */
export function buildIndexes(
  data: VotesData,
  held: ReadonlySet<string> = heldHeadshots(),
): { bills: BillRow[]; members: MemberRow[] } {
  const bills = [...data.bills.values()]
    .filter(bill => votesOnBill(data, bill.id).length > 0)
    .map(bill => toBillRow(data, bill))
    .sort((a, b) => (a.d < b.d ? 1 : a.d > b.d ? -1 : a.i.localeCompare(b.i)));

  const byMember = memberCasts(data);
  const members: MemberRow[] = [];
  for (const [bioguide, casts] of byMember) {
    const leg = data.legislators.get(bioguide);
    if (!leg) throw new FinderIndexError(`${bioguide} has casts but no legislator file`);
    const row = toMemberRow(leg, casts.length, held.has(bioguide));
    if (row) members.push(row);
  }
  // By surname: the unfiltered list is a roster, and a roster is read that way.
  const sortName = (b: string) => data.legislators.get(b)?.sortName ?? b;
  members.sort((a, b) => sortName(a.b).localeCompare(sortName(b.b)) || a.b.localeCompare(b.b));
  return { bills, members };
}

export function measure(files: Record<string, string>) {
  const per = Object.entries(files).map(([name, json]) => ({
    name,
    bytes: Buffer.byteLength(json),
    gzip: gzipSync(json).length,
  }));
  return { per, gzip: per.reduce((n, f) => n + f.gzip, 0) };
}

const kb = (n: number) => `${(n / 1024).toFixed(1)} KB`;

export type FinderIndexReport = {
  members: number;
  bills: number;
  votes: number;
  files: Array<{ name: string; rows: number; bytes: number; gzip: number }>;
  indexGzip: number;
  votesBytes: number;
  votesGzip: number;
  largestCastsGzip: number;
  drilldownGzip: number;
};

/**
 * Write the finder's files and the drill-down's.
 *
 * @throws FinderIndexError when a file is over its budget, or a row cannot be trusted
 */
export function writeFinderIndex(options: {
  data?: VotesData;
  outDir?: string;
  held?: ReadonlySet<string>;
  indexBudget?: number;
  drilldownBudget?: number;
} = {}): FinderIndexReport {
  const data = options.data ?? loadVotesData();
  const outDir = options.outDir ?? OUT_DIR;
  const indexBudget = options.indexBudget ?? INDEX_BUDGET_GZIP_BYTES;
  const drilldownBudget = options.drilldownBudget ?? DRILLDOWN_BUDGET_GZIP_BYTES;

  const { bills, members } = buildIndexes(data, options.held);
  const { votes, casts } = toVoteIndex(data);

  const files = {
    'members.json': JSON.stringify(members),
    'bills.json': JSON.stringify(bills),
  };

  fs.mkdirSync(outDir, { recursive: true });
  for (const [name, json] of Object.entries(files)) {
    fs.writeFileSync(path.join(outDir, name), json);
  }

  // The drill-down's own files: the shared vote index, and one file per member.
  const votesJson = JSON.stringify(votes);
  fs.writeFileSync(path.join(outDir, 'votes.json'), votesJson);

  const membersDir = path.join(outDir, 'members');
  fs.rmSync(membersDir, { recursive: true, force: true });
  fs.mkdirSync(membersDir, { recursive: true });
  let largestCastsGzip = 0;
  for (const row of members) {
    const json = JSON.stringify(casts.get(row.b) ?? []);
    largestCastsGzip = Math.max(largestCastsGzip, gzipSync(json).length);
    fs.writeFileSync(path.join(membersDir, `${row.b}.json`), json);
  }

  const { per, gzip } = measure(files);
  const rows: Record<string, number> = { 'members.json': members.length, 'bills.json': bills.length };
  const votesGzip = gzipSync(votesJson).length;
  const report: FinderIndexReport = {
    members: members.length,
    bills: bills.length,
    votes: votes.length,
    files: per.map(f => ({ ...f, rows: rows[f.name] })),
    indexGzip: gzip,
    votesBytes: Buffer.byteLength(votesJson),
    votesGzip,
    largestCastsGzip,
    drilldownGzip: votesGzip + largestCastsGzip,
  };

  if (report.indexGzip > indexBudget) {
    throw new FinderIndexError(
      `index is ${kb(report.indexGzip)} gzipped, over the ${kb(indexBudget)} budget — drop a field before adding one`,
    );
  }
  if (report.drilldownGzip > drilldownBudget) {
    throw new FinderIndexError(
      `opening a record costs ${kb(report.drilldownGzip)} gzipped, over the ${kb(drilldownBudget)} budget`,
    );
  }
  return report;
}

export function formatFinderReport(report: FinderIndexReport): string {
  return [
    ...report.files.map(f => `finder index: ${f.name} — ${f.rows} rows, ${kb(f.bytes)} (${kb(f.gzip)} gzipped)`),
    `finder index: ${kb(report.indexGzip)} gzipped combined, budget ${kb(INDEX_BUDGET_GZIP_BYTES)}`,
    // What a reader pays to open one member's record, rather than to search.
    `drill-down: votes.json — ${report.votes} rows, ${kb(report.votesBytes)} (${kb(report.votesGzip)} gzipped)` +
      ` · ${report.members} member files, largest ${kb(report.largestCastsGzip)} gzipped`,
    `drill-down: ${kb(report.drilldownGzip)} gzipped for the first record opened, budget ${kb(DRILLDOWN_BUDGET_GZIP_BYTES)}`,
  ].join('\n');
}

if (process.argv[1] && import.meta.url === `file://${process.argv[1]}`) {
  try {
    console.log(formatFinderReport(writeFinderIndex()));
  } catch (err: unknown) {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  }
}
