/**
 * The site's one way into the vote data `vfu votes-sync` writes.
 *
 * Every file is read once per process and checked with the votes package's
 * Zod schemas, so a page, an index builder and a test all see the same,
 * validated data. Types come from `@votedforus/votes/types`; nothing here
 * redefines a file's shape.
 *
 * Layout under the data directory (see the votes README):
 *
 *   {congress}/votes/{voteId}.json
 *   {congress}/bills/{billId}.json
 *   {congress}/amendments/{id}.json
 *   {congress}/rosters/{house|senate}.json
 *   legislators/{bioguide}.json
 *
 * The site shows votes on bills only: a vote is shown when some bill lists it
 * in `voteIds`, which includes amendment and procedural votes on that bill.
 * Votes whose subjects are only nominations or treaties are left out.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import { RosterIndex } from '@votedforus/votes';
import type {
  AmendmentFile,
  BillFile,
  Chamber,
  LegislatorFile,
  RosterFile,
  VoteFile,
} from '@votedforus/votes/types';
import {
  amendmentFileSchema,
  billFileSchema,
  legislatorFileSchema,
  rosterFileSchema,
  voteFileSchema,
} from '../votes.zod';

/**
 * Where `vfu votes-sync` writes: `src/data` under the directory the build,
 * the scripts and the tests run from (the repo root). `VOTES_DATA_DIR`
 * overrides it (tests, scratch runs).
 *
 * Not worked out from this module's own URL: `astro build` bundles it into a
 * chunk under `dist/`, where two directories up holds no data, and every
 * page that reads it was silently left out of the build.
 */
export const VOTES_DATA_DIR = process.env.VOTES_DATA_DIR
  ? path.resolve(process.env.VOTES_DATA_DIR)
  : path.join(process.cwd(), 'src', 'data');

/** What a voice or unanimous-consent vote records for each voting member seated that day. */
export const NO_RECORDED_OBJECTION = 'noRecordedObjection';

export class VotesDataError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'VotesDataError';
  }
}

export type VotesData = {
  /** Votes on bills, oldest first. */
  votes: VoteFile[];
  voteById: Map<string, VoteFile>;
  bills: Map<string, BillFile>;
  amendments: Map<string, AmendmentFile>;
  /** Keyed `{congress}-{chamber}`. */
  rosters: Map<string, RosterIndex>;
  legislators: Map<string, LegislatorFile>;
  /** The bill each shown vote is listed under. */
  billOfVote: Map<string, string>;
};

type Schema<T> = { safeParse(input: unknown): { success: true; data: T } | { success: false; error: { message: string } } };

function readJsonFiles<T>(dir: string, schema: Schema<T>): T[] {
  if (!fs.existsSync(dir)) return [];
  const out: T[] = [];
  for (const file of fs.readdirSync(dir).filter((f) => f.endsWith('.json')).sort()) {
    const full = path.join(dir, file);
    const parsed = schema.safeParse(JSON.parse(fs.readFileSync(full, 'utf8')));
    if (!parsed.success) throw new VotesDataError(`${full} does not match its schema: ${parsed.error.message}`);
    out.push(parsed.data);
  }
  return out;
}

function congressDirs(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter((d) => /^\d+$/.test(d)).sort();
}

/** Sort key: a roll call's start time, or a voice/consent vote's action date and time. */
export function voteTime(vote: VoteFile): string {
  if (vote.kind === 'roll-call') return vote.date;
  return vote.time ? `${vote.date}T${vote.time}` : vote.date;
}

/** The day a vote is listed under, YYYY-MM-DD. */
export function voteDay(vote: VoteFile): string {
  return vote.date.slice(0, 10);
}

function byTime(a: VoteFile, b: VoteFile): number {
  const ta = voteTime(a);
  const tb = voteTime(b);
  return ta < tb ? -1 : ta > tb ? 1 : a.id.localeCompare(b.id);
}

/**
 * Read and check every file under a data directory.
 *
 * @param dir - Defaults to {@link VOTES_DATA_DIR}
 * @returns Everything the site shows, with the lookups pages need
 * @throws When `dir` does not exist
 */
export function readVotesData(dir = VOTES_DATA_DIR): VotesData {
  // No data directory is a mistake, never an empty site: a build would leave out every page that reads it
  if (!fs.existsSync(dir)) throw new Error(`No vote data at ${dir}: run from the repo root, or set VOTES_DATA_DIR`);
  const allVotes = new Map<string, VoteFile>();
  const bills = new Map<string, BillFile>();
  const amendments = new Map<string, AmendmentFile>();
  const rosters = new Map<string, RosterIndex>();

  for (const congress of congressDirs(dir)) {
    const base = path.join(dir, congress);
    for (const v of readJsonFiles<VoteFile>(path.join(base, 'votes'), voteFileSchema as Schema<VoteFile>)) allVotes.set(v.id, v);
    for (const b of readJsonFiles<BillFile>(path.join(base, 'bills'), billFileSchema as Schema<BillFile>)) bills.set(b.id, b);
    for (const a of readJsonFiles<AmendmentFile>(path.join(base, 'amendments'), amendmentFileSchema as Schema<AmendmentFile>)) {
      amendments.set(a.id, a);
    }
    for (const r of readJsonFiles<RosterFile>(path.join(base, 'rosters'), rosterFileSchema as Schema<RosterFile>)) {
      rosters.set(`${r.congress}-${r.chamber}`, new RosterIndex(r));
    }
  }

  const legislators = new Map<string, LegislatorFile>();
  for (const l of readJsonFiles<LegislatorFile>(path.join(dir, 'legislators'), legislatorFileSchema as Schema<LegislatorFile>)) {
    legislators.set(l.bioguide, l);
  }

  // A vote belongs to the bill it names as a subject; failing that (an
  // amendment vote that names only the amendment), to the first bill that
  // lists it.
  const billOfVote = new Map<string, string>();
  for (const vote of allVotes.values()) {
    const named = vote.subjects.find((s) => s.type === 'bill' && bills.has(s.id));
    if (named) billOfVote.set(vote.id, named.id);
  }
  for (const bill of [...bills.values()].sort((a, b) => a.id.localeCompare(b.id))) {
    for (const voteId of bill.voteIds) {
      if (!allVotes.has(voteId)) throw new VotesDataError(`${bill.id} lists vote ${voteId}, which has no file`);
      if (!billOfVote.has(voteId)) billOfVote.set(voteId, bill.id);
    }
  }

  const votes = [...allVotes.values()].filter((v) => billOfVote.has(v.id)).sort(byTime);
  return {
    votes,
    voteById: new Map(votes.map((v) => [v.id, v])),
    bills,
    amendments,
    rosters,
    legislators,
    billOfVote,
  };
}

const cache = new Map<string, VotesData>();

/** {@link readVotesData}, read once per directory per process. */
export function loadVotesData(dir = VOTES_DATA_DIR): VotesData {
  let data = cache.get(dir);
  if (!data) {
    data = readVotesData(dir);
    cache.set(dir, data);
  }
  return data;
}

/** The roster for a vote's chamber, or an error naming the vote. */
export function rosterFor(data: VotesData, vote: Pick<VoteFile, 'id' | 'congress' | 'chamber'>): RosterIndex {
  const roster = data.rosters.get(`${vote.congress}-${vote.chamber}`);
  if (!roster) throw new VotesDataError(`${vote.id}: no ${vote.chamber} roster for the ${vote.congress}th Congress`);
  return roster;
}

/**
 * Each member's cast on one vote: the official cast text on a roll call
 * ("Yea", "Aye", "Not Voting", …), or {@link NO_RECORDED_OBJECTION} for each
 * voting member seated that day on a voice or unanimous-consent vote.
 *
 * @returns `[bioguide, cast]` pairs, sorted by bioguide
 */
export function castsOf(data: VotesData, vote: VoteFile): Array<[string, string]> {
  const casts: Array<[string, string]> = [];
  if (vote.kind === 'roll-call') {
    for (const [cast, ids] of Object.entries(vote.positions)) for (const id of ids) casts.push([id, cast]);
  } else {
    for (const seat of rosterFor(data, vote).seatedOn(vote.date)) casts.push([seat.bioguide, NO_RECORDED_OBJECTION]);
  }
  return casts.sort((a, b) => a[0].localeCompare(b[0]));
}

const memberCastsCache = new WeakMap<VotesData, Map<string, Array<[string, string]>>>();

/**
 * Every member's casts on every shown vote, built in one pass.
 *
 * @returns bioguide → `[voteId, cast]` pairs, oldest vote first
 */
export function memberCasts(data: VotesData): Map<string, Array<[string, string]>> {
  let byMember = memberCastsCache.get(data);
  if (byMember) return byMember;
  byMember = new Map();
  for (const vote of data.votes) {
    for (const [id, cast] of castsOf(data, vote)) {
      const list = byMember.get(id);
      if (list) list.push([vote.id, cast]);
      else byMember.set(id, [[vote.id, cast]]);
    }
  }
  memberCastsCache.set(data, byMember);
  return byMember;
}

/** Votes on one bill, oldest first. */
export function votesOnBill(data: VotesData, billId: string): VoteFile[] {
  const bill = data.bills.get(billId);
  if (!bill) return [];
  return bill.voteIds.map((id) => data.voteById.get(id)).filter((v): v is VoteFile => !!v).sort(byTime);
}

/** Whether a vote is the bill's last vote in its chamber before the President. */
export function isFinalChamberVote(bill: Pick<BillFile, 'finalVotes'> | undefined, vote: Pick<VoteFile, 'id' | 'chamber'>): boolean {
  return bill?.finalVotes[vote.chamber as Chamber] === vote.id;
}
