/**
 * The data module against real `vfu votes-sync` output
 * (`scripts/fixtures/votes`, see its README).
 */
import { describe, it } from 'node:test';
import { strict as assert } from 'node:assert';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { castCategory } from '@votedforus/votes';
import {
  NO_RECORDED_OBJECTION,
  VotesDataError,
  castsOf,
  isFinalChamberVote,
  memberCasts,
  readVotesData,
  VOTES_DATA_DIR,
  votesOnBill,
} from './votesData.js';

const FIXTURES = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'scripts', 'fixtures', 'votes');
const data = readVotesData(FIXTURES);

describe('readVotesData', () => {
  it('throws for a data directory that does not exist, rather than reading an empty site', () => {
    const missing = path.join(os.tmpdir(), `vfu-no-data-${process.pid}`);
    assert.throws(() => readVotesData(missing), /No vote data at .*vfu-no-data-/);
  });

  it('reads src/data under the working directory by default, wherever this module is bundled', () => {
    assert.equal(VOTES_DATA_DIR, process.env.VOTES_DATA_DIR ? path.resolve(process.env.VOTES_DATA_DIR) : path.join(process.cwd(), 'src', 'data'));
  });

  it('reads and checks every file', () => {
    assert.deepEqual(data.votes.map(v => v.id), ['119-s-20251008-s254-uc', '119-h-2-123', '119-s-2-251'], 'oldest first');
    assert.deepEqual([...data.bills.keys()].sort(), ['119-hres-1175', '119-s-254', '119-sjres-197']);
    assert.deepEqual([...data.amendments.keys()], ['119-hamdt-175']);
    assert.deepEqual([...data.rosters.keys()].sort(), ['119-house', '119-senate']);
    assert.ok(data.legislators.size > 500);
  });

  it('lists an amendment vote under the bill it names', () => {
    assert.equal(data.billOfVote.get('119-h-2-123'), '119-hres-1175');
    assert.equal(data.billOfVote.get('119-s-2-251'), '119-sjres-197');
    assert.equal(data.billOfVote.get('119-s-20251008-s254-uc'), '119-s-254');
  });

  it('refuses a file that breaks its schema', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'votes-data-'));
    try {
      fs.cpSync(FIXTURES, dir, { recursive: true });
      const file = path.join(dir, '119', 'votes', '119-s-2-251.json');
      const vote = JSON.parse(fs.readFileSync(file, 'utf8'));
      delete vote.officialCounts;
      fs.writeFileSync(file, JSON.stringify(vote));
      assert.throws(() => readVotesData(dir), VotesDataError);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('refuses a bill that lists a vote with no file', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'votes-data-'));
    try {
      fs.cpSync(FIXTURES, dir, { recursive: true });
      fs.rmSync(path.join(dir, '119', 'votes', '119-s-2-251.json'));
      assert.throws(() => readVotesData(dir), /119-sjres-197 lists vote 119-s-2-251/);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('leaves out votes no bill lists', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'votes-data-'));
    try {
      fs.cpSync(FIXTURES, dir, { recursive: true });
      // A nomination vote: its only subject is a nomination.
      const vote = JSON.parse(fs.readFileSync(path.join(dir, '119', 'votes', '119-s-2-251.json'), 'utf8'));
      vote.id = '119-s-2-999';
      vote.rollNumber = 999;
      vote.subjects = [{ type: 'nomination', id: '119-pn-1355' }];
      fs.writeFileSync(path.join(dir, '119', 'votes', '119-s-2-999.json'), JSON.stringify(vote));
      const read = readVotesData(dir);
      assert.ok(!read.voteById.has('119-s-2-999'));
      assert.equal(read.votes.length, 3);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('castsOf', () => {
  it('reads a roll call\'s positions, and they add up to the official counts', () => {
    for (const vote of data.votes) {
      if (vote.kind !== 'roll-call') continue;
      const counted = { affirmative: 0, negative: 0, present: 0, notVoting: 0 };
      for (const [id, cast] of castsOf(data, vote)) {
        const category = castCategory(cast);
        assert.ok(category, `${vote.id}: ${id} has an unrecognised cast "${cast}"`);
        counted[category]++;
      }
      assert.deepEqual(counted, vote.officialCounts, vote.id);
    }
  });

  it('gives every voting member seated that day no recorded objection on a consent vote', () => {
    const vote = data.voteById.get('119-s-20251008-s254-uc');
    assert.ok(vote);
    const casts = castsOf(data, vote);
    assert.equal(casts.length, 100, 'the Senate');
    assert.ok(casts.every(([, cast]) => cast === NO_RECORDED_OBJECTION));
  });
});

describe('member and bill lookups', () => {
  it('gathers each member\'s casts in vote order', () => {
    const byMember = memberCasts(data);
    // A senator seated on both Senate votes has both, consent vote first.
    const senator = castsOf(data, data.voteById.get('119-s-2-251')!)[0][0];
    const own = byMember.get(senator)!.map(([id]) => id);
    assert.deepEqual(own, ['119-s-20251008-s254-uc', '119-s-2-251']);
  });

  it('lists a bill\'s votes oldest first', () => {
    assert.deepEqual(votesOnBill(data, '119-hres-1175').map(v => v.id), ['119-h-2-123']);
    assert.deepEqual(votesOnBill(data, '119-hr-999'), []);
  });

  it('knows a bill\'s final chamber votes', () => {
    const vote = data.voteById.get('119-s-2-251')!;
    assert.equal(isFinalChamberVote({ finalVotes: { senate: '119-s-2-251' } }, vote), true);
    assert.equal(isFinalChamberVote({ finalVotes: {} }, vote), false);
    assert.equal(isFinalChamberVote(undefined, vote), false);
  });
});
