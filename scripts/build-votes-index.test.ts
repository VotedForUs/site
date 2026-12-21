/**
 * The votes list index, built from real `vfu votes-sync` output
 * (`scripts/fixtures/votes`, see its README).
 */
import { memberCastsForDisplay } from '../src/utils/memberCastsForDisplay.js';
import { describe, it } from 'node:test';
import { strict as assert } from 'node:assert';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { RollCallVoteFile, VoteFile } from '@votedforus/votes/types';
import { readVotesData, type VotesData } from '../src/utils/votesData.js';
import { castsForVote, type VoteListRow } from '../src/utils/votesList.js';
import {
  DAYS_PER_WEEK,
  VotesIndexError,
  partySplitOf,
  tallyOf,
  toVoteMember,
  toVoteWeeks,
  toVotesList,
  writeVotesIndex,
} from './build-votes-index.js';

const FIXTURES = path.resolve(path.dirname(fileURLToPath(import.meta.url)), 'fixtures', 'votes');
const data = readVotesData(FIXTURES);
const senate = data.voteById.get('119-s-2-251') as RollCallVoteFile;
const house = data.voteById.get('119-h-2-123') as RollCallVoteFile;

/** The fixture data with extra votes, each listed under an existing bill. */
function withVotes(extra: Array<{ vote: VoteFile; bill: string }>): VotesData {
  const votes = [...data.votes, ...extra.map(e => e.vote)];
  const billOfVote = new Map(data.billOfVote);
  for (const e of extra) billOfVote.set(e.vote.id, e.bill);
  return { ...data, votes, voteById: new Map(votes.map(v => [v.id, v])), billOfVote };
}

describe('tallyOf', () => {
  it('copies the official counts in list order', () => {
    assert.deepEqual(tallyOf(senate), [48, 51, 0, 1]);
    assert.deepEqual(tallyOf(house), [200, 220, 0, 11]);
  });
});

describe('partySplitOf', () => {
  it('lists affirmative and negative by party in the fixed D, R, I order', () => {
    const split = partySplitOf(senate);
    assert.ok(split);
    const order = split.map(([p]) => p);
    assert.deepEqual(order, ['D', 'R', 'I'].filter(p => order.includes(p)));
    const total = split.reduce((sum, [, yea, nay]) => sum + yea + nay, 0);
    assert.equal(total, senate.officialCounts.affirmative + senate.officialCounts.negative);
  });

  it('leaves out a party with neither', () => {
    const vote = {
      ...senate,
      partyCounts: { source: 'official' as const, parties: { R: { affirmative: 2, negative: 1, present: 0, notVoting: 0 }, D: { affirmative: 0, negative: 0, present: 0, notVoting: 3 } } },
    };
    assert.deepEqual(partySplitOf(vote), [['R', 2, 1]]);
  });
});

describe('toVotesList', () => {
  const { rows, casts } = toVotesList(data);
  const byId = new Map(rows.map(r => [r.i, r]));

  it('lists every vote on a bill newest first, consent votes without a tally but with their members', () => {
    assert.deepEqual(rows.map(r => r.i), ['119-s-2-251', '119-h-2-123', '119-s-20251008-s254-uc']);
    const consent = byId.get('119-s-20251008-s254-uc') as VoteListRow;
    assert.equal(consent.k, 'unanimous-consent');
    assert.equal(consent.y, undefined);
    assert.equal(consent.r, undefined);
    // Every voting senator seated that day, as a Yea by consent (memberCastsForDisplay)
    assert.deepEqual(casts.get(consent.i), memberCastsForDisplay(data, data.votes.find(v => v.id === consent.i)!));
    assert.ok(Object.values(casts.get(consent.i)!).every(c => c === 'Yea'));
  });

  it('names the bill, chamber, question and outcome', () => {
    const row = byId.get('119-h-2-123') as VoteListRow;
    assert.equal(row.b, '119-hres-1175');
    assert.equal(row.c, 'house');
    assert.equal(row.q, house.question);
    assert.equal(row.s, house.outcome);
    assert.equal(row.r, 123);
    assert.equal(row.t, house.date);
    assert.deepEqual(row.y, tallyOf(house));
  });

  it('uses the action text as a consent vote\'s question', () => {
    const vote = data.voteById.get('119-s-20251008-s254-uc');
    assert.ok(vote && vote.kind !== 'roll-call');
    assert.equal(byId.get(vote.id)?.q, vote.actionText);
  });

  it('marks a bill\'s final chamber vote', () => {
    const bills = new Map(data.bills);
    const bill = bills.get('119-sjres-197')!;
    bills.set(bill.id, { ...bill, finalVotes: { senate: '119-s-2-251' } });
    const marked = toVotesList({ ...data, bills }).rows;
    assert.equal(marked.find(r => r.i === '119-s-2-251')?.f, 1);
    assert.equal(rows.find(r => r.i === '119-s-2-251')?.f, undefined);
  });

  it('puts seven voting days in each week, newest week 0', () => {
    const extra = Array.from({ length: DAYS_PER_WEEK }, (_, n) => ({
      vote: { ...senate, id: `119-s-2-${300 + n}`, rollNumber: 300 + n, date: `2026-10-${String(10 + n).padStart(2, '0')}T12:00:00-04:00` },
      bill: '119-sjres-197',
    }));
    const weeks = toVotesList(withVotes(extra)).rows.map(r => [r.d, r.w]);
    assert.deepEqual(weeks.slice(0, DAYS_PER_WEEK).map(([, w]) => w), Array(DAYS_PER_WEEK).fill(0));
    assert.ok(weeks.slice(DAYS_PER_WEEK).every(([, w]) => w === 1));
  });

  it('throws on a vote no bill lists', () => {
    const lonely = { ...data, billOfVote: new Map([...data.billOfVote].filter(([id]) => id !== '119-s-2-251')) };
    assert.throws(() => toVotesList(lonely), VotesIndexError);
  });
});

describe('toVoteWeeks', () => {
  const { rows, casts } = toVotesList(data);
  const [week] = toVoteWeeks(rows, casts);

  it('aligns each roll call to its chamber roster, and round-trips through castsForVote', () => {
    const row = rows.find(r => r.i === '119-s-2-251') as VoteListRow;
    const back = Object.fromEntries(castsForVote(week, row));
    for (const [cast, ids] of Object.entries(senate.positions)) for (const id of ids) assert.equal(back[id], cast);
  });

  it('lists a consent vote\'s seated members as Yea, and round-trips through castsForVote', () => {
    const row = rows.find(r => r.i === '119-s-20251008-s254-uc') as VoteListRow;
    const back = castsForVote(week, row);
    const want = memberCastsForDisplay(data, data.votes.find(v => v.id === row.i)!);
    assert.equal(back.length, Object.keys(want).length);
    for (const [id, cast] of back) assert.equal(cast, want[id]);
  });
});

describe('toVoteMember', () => {
  it('names a member by surname, with party, state and a representative\'s district', () => {
    const base = [...data.legislators.values()].find(l => l.chamber === 'house' && typeof l.district === 'number')!;
    const rep = { ...base, portrait: { ...base.portrait, file: null } } as typeof base;
    assert.deepEqual(toVoteMember(rep), [rep.lastName, rep.displayName, rep.party.charAt(0), rep.state, rep.district]);
    const senBase = [...data.legislators.values()].find(l => l.chamber === 'senate')!;
    const sen = { ...senBase, portrait: { ...senBase.portrait, file: null } } as typeof senBase;
    assert.equal(toVoteMember(sen).length, 4);
  });

  it('flags a portrait the site serves, holding the district place with null for a senator', () => {
    const base = [...data.legislators.values()].find(l => l.chamber === 'senate')!;
    const sen = { ...base, portrait: { ...base.portrait, file: `portraits/${base.bioguide}.jpg` } } as typeof base;
    assert.deepEqual(toVoteMember(sen).slice(4), [null, 1]);
    const repBase = [...data.legislators.values()].find(l => l.chamber === 'house' && typeof l.district === 'number')!;
    const rep = { ...repBase, portrait: { ...repBase.portrait, file: `portraits/${repBase.bioguide}.jpg` } } as typeof repBase;
    assert.deepEqual(toVoteMember(rep).slice(4), [rep.district, 1]);
  });
});

describe('writeVotesIndex', () => {
  it('writes index.json, members.json and one file per week, and reports their sizes', () => {
    const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'votes-index-'));
    try {
      const report = writeVotesIndex({ data, outDir });
      assert.equal(report.votes, 3);
      assert.equal(report.rollCalls, 2);
      assert.equal(report.weeks, 1);
      const index = JSON.parse(fs.readFileSync(path.join(outDir, 'index.json'), 'utf8')) as VoteListRow[];
      assert.equal(index.length, 3);
      const members = JSON.parse(fs.readFileSync(path.join(outDir, 'members.json'), 'utf8')) as Record<string, unknown>;
      const listed = new Set([...toVotesList(data).casts.values()].flatMap(c => Object.keys(c)));
      assert.equal(Object.keys(members).length, listed.size, 'only members on some vote\'s list');
      assert.ok(fs.existsSync(path.join(outDir, 'weeks', '0.json')));
    } finally {
      fs.rmSync(outDir, { recursive: true, force: true });
    }
  });

  it('clears week files left by a previous run', () => {
    const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'votes-index-'));
    try {
      fs.mkdirSync(path.join(outDir, 'weeks'), { recursive: true });
      fs.writeFileSync(path.join(outDir, 'weeks', '9.json'), '{}');
      writeVotesIndex({ data, outDir });
      assert.ok(!fs.existsSync(path.join(outDir, 'weeks', '9.json')));
    } finally {
      fs.rmSync(outDir, { recursive: true, force: true });
    }
  });

  it('throws over either budget', () => {
    const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'votes-index-'));
    try {
      assert.throws(() => writeVotesIndex({ data, outDir, indexBudget: 10 }), /over the/);
      assert.throws(() => writeVotesIndex({ data, outDir, weekBudget: 10 }), /over the/);
    } finally {
      fs.rmSync(outDir, { recursive: true, force: true });
    }
  });

  it('throws when someone on a roll has no legislator file', () => {
    const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'votes-index-'));
    try {
      const legislators = new Map(data.legislators);
      legislators.delete(senate.positions.Yea[0]);
      assert.throws(() => writeVotesIndex({ data: { ...data, legislators }, outDir }), /has no legislator file/);
    } finally {
      fs.rmSync(outDir, { recursive: true, force: true });
    }
  });
});
