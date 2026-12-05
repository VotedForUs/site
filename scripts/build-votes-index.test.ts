/**
 * Tests for the votes list index. Congress 999 keeps the fixtures away from
 * any editorial entry on disk.
 */
import { describe, it } from 'node:test';
import { strict as assert } from 'node:assert';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { fixtureBill, fixtureBillNoVotes, makeDataDir } from './fixtures/dataDir.js';
import type { RawBill } from './build-finder-index.js';
import {
  DAYS_PER_WEEK,
  VotesIndexError,
  formatVotesReport,
  partySplitOf,
  partiesOf,
  readVoteMembers,
  tallyOf,
  toVoteWeeks,
  toVotesList,
  writeVotesIndex,
} from './build-votes-index.js';
import { castsForVote, type VoteWeek } from '../src/utils/votesList.js';

/** A bill with one roll call on each of `days` consecutive days in January. */
function billVotingOn(days: number, over: Partial<RawBill> = {}): RawBill {
  return {
    id: '999-HR-7',
    congress: 999,
    type: 'HR',
    number: 7,
    title: 'A bill.',
    lastActionDate: '2025-01-31',
    actions: {
      actions: Array.from({ length: days }, (_, n) => {
        const day = `2025-01-${String(n + 1).padStart(2, '0')}`;
        return {
          actionDate: day,
          text: `Roll ${n + 1}`,
          recordedVotes: [{
            id: `999-HR-7-${n + 1}`, chamber: 'House', rollNumber: n + 1, question: 'On Passage',
            result: 'Passed', date: `${day}T15:00:00Z`, votes: { A000055: 'Yea', R000579: 'Nay' },
          }],
        };
      }),
    },
    ...over,
  };
}

describe('tallyOf', () => {
  it('reads the Senate count first', () => {
    assert.deepEqual(tallyOf({ senateCount: { yeas: 48, nays: 51, present: '', absent: 1 }, votes: { X: 'Yea' } }), [48, 51, 0, 1]);
  });

  it('sums House party totals', () => {
    const vote = {
      votePartyTotal: [
        { voteParty: 'R', yeaTotal: 216, nayTotal: 2, presentTotal: 0, notVotingTotal: 1 },
        { voteParty: 'D', yeaTotal: 2, nayTotal: 210, presentTotal: 1, notVotingTotal: 3 },
      ],
    };
    assert.deepEqual(tallyOf(vote), [218, 212, 1, 4]);
  });

  it('counts the roll when the data carries no totals', () => {
    assert.deepEqual(tallyOf({ votes: { A: 'Aye', B: 'No', C: 'Present', D: 'Not Voting', E: 'Yea' } }), [2, 1, 1, 1]);
  });
});

describe('partySplitOf', () => {
  it('uses official party totals, largest party first', () => {
    const vote = {
      votePartyTotal: [
        { voteParty: 'D', yeaTotal: 0, nayTotal: 44 },
        { voteParty: 'I', yeaTotal: 0, nayTotal: 2 },
        { voteParty: 'R', yeaTotal: 51, nayTotal: 2 },
      ],
    };
    assert.deepEqual(partySplitOf(vote, new Map()), [['R', 51, 2], ['D', 0, 44], ['I', 0, 2]]);
  });

  it('counts the roll by member party otherwise, skipping unknown members and non-votes', () => {
    const parties = new Map([['A', 'R'], ['B', 'D'], ['C', 'D']]);
    const vote = { votes: { A: 'Yea', B: 'Nay', C: 'Not Voting', Z: 'Yea' } };
    assert.deepEqual(partySplitOf(vote, parties), [['D', 0, 1], ['R', 1, 0]]);
  });

  it('is undefined when nothing can be attributed', () => {
    assert.equal(partySplitOf({ votes: { Z: 'Yea' } }, new Map()), undefined);
  });
});

describe('toVotesList', () => {
  it('lists every vote newest first, voice votes included without a tally', () => {
    const { rows, casts } = toVotesList([fixtureBill, fixtureBillNoVotes], new Map([['A000055', 'R'], ['R000579', 'D']]));
    assert.deepEqual(rows.map(r => r.i), ['999-HR-26-2', '999-HR-26-1']);
    const [voice, roll] = rows;
    assert.equal(voice.k, 'voice');
    assert.equal(voice.c, 'senate');
    assert.equal(voice.y, undefined);
    assert.equal(voice.r, undefined);
    assert.equal(casts.has(voice.i), false);
    assert.deepEqual(roll.y, [2, 1, 0, 0]);
    // A tie in size falls back to the party letter.
    assert.deepEqual(roll.p, [['D', 0, 1], ['R', 1, 0]]);
    assert.equal(roll.r, 40);
    assert.equal(roll.d, '2025-02-12');
  });

  it('marks the last vote in each chamber of a bill that became law', () => {
    const law: RawBill = {
      ...fixtureBill,
      actions: { actions: [...(fixtureBill.actions?.actions ?? []), { type: 'BecameLaw', actionDate: '2025-03-05' }] },
    } as RawBill;
    const { rows } = toVotesList([law]);
    assert.deepEqual(rows.map(r => [r.i, r.f]), [['999-HR-26-2', 1], ['999-HR-26-1', 1]]);
    assert.deepEqual(toVotesList([fixtureBill]).rows.map(r => r.f), [undefined, undefined]);
  });

  it('keeps a time only when the data has one', () => {
    const { rows } = toVotesList([billVotingOn(1)]);
    assert.equal(rows[0].t, '2025-01-01T15:00:00Z');
    assert.equal(toVotesList([fixtureBill]).rows[0].t, undefined);
  });

  it('orders a timed vote before an untimed one on the same day, then by roll', () => {
    const bill: RawBill = {
      ...billVotingOn(0),
      actions: {
        actions: [{
          actionDate: '2025-01-01',
          recordedVotes: [
            { id: 'a', chamber: 'House', rollNumber: 1, votes: { A: 'Yea' } },
            { id: 'b', chamber: 'House', rollNumber: 2, votes: { A: 'Yea' } },
            { id: 'c', chamber: 'House', rollNumber: 3, date: '2025-01-01T10:00:00Z', votes: { A: 'Yea' } },
          ],
        }],
      },
    };
    assert.deepEqual(toVotesList([bill]).rows.map(r => r.i), ['c', 'b', 'a']);
  });

  it('puts seven voting days in each week, newest week 0', () => {
    const { rows } = toVotesList([billVotingOn(DAYS_PER_WEEK + 2)]);
    assert.deepEqual(rows.map(r => r.w), [0, 0, 0, 0, 0, 0, 0, 1, 1]);
  });

  it('throws on a vote with no id or no date', () => {
    const noId = billVotingOn(1);
    delete noId.actions!.actions![0].recordedVotes![0].id;
    assert.throws(() => toVotesList([noId]), VotesIndexError);

    const noDate = billVotingOn(1);
    delete noDate.actions!.actions![0].actionDate;
    delete noDate.actions!.actions![0].recordedVotes![0].date;
    assert.throws(() => toVotesList([noDate]), VotesIndexError);
  });
});

describe('toVoteWeeks', () => {
  it('aligns each roll call to its chamber roster, and round-trips through castsForVote', () => {
    const { rows, casts } = toVotesList([fixtureBill]);
    const [week] = toVoteWeeks(rows, casts);
    assert.deepEqual(week.r, { house: ['A000055', 'R000579', 'Z999999'], senate: [] });
    assert.deepEqual(week.v, { '999-HR-26-1': 'YNY' });
    const roll = rows.find(r => r.i === '999-HR-26-1')!;
    assert.deepEqual(castsForVote(week, roll), [['A000055', 'Yea'], ['R000579', 'Nay'], ['Z999999', 'Yea']]);
  });

  it('marks a roster seat that was not on a roll with -', () => {
    const bill: RawBill = {
      ...billVotingOn(2),
    };
    bill.actions!.actions![1].recordedVotes![0].votes = { A000055: 'Not Voting', B000001: 'Present' };
    const { rows, casts } = toVotesList([bill]);
    const [week] = toVoteWeeks(rows, casts);
    assert.deepEqual(week.r.house, ['A000055', 'B000001', 'R000579']);
    assert.equal(week.v['999-HR-7-1'], 'Y-N');
    assert.equal(week.v['999-HR-7-2'], 'VP-');
    const second = rows.find(r => r.i === '999-HR-7-2')!;
    assert.deepEqual(castsForVote(week, second), [['A000055', 'Not Voting'], ['B000001', 'Present']]);
  });

  it('gives a vote with no roll no casts', () => {
    const week: VoteWeek = { r: { house: [], senate: ['S000033'] }, v: {} };
    assert.deepEqual(castsForVote(week, { i: '999-HR-26-2', c: 'senate' }), []);
  });
});

describe('readVoteMembers', () => {
  it('names each legislator by surname, with party, state and a representative\'s district', () => {
    const { dataDir, cleanup } = makeDataDir();
    try {
      const members = readVoteMembers(dataDir);
      assert.deepEqual(members.A000055, ['Aderholt', 'Robert B. Aderholt', 'R', 'AL', 4]);
      assert.deepEqual(members.S000033, ['Sanders', 'Bernard Sanders', 'I', 'VT']);
      assert.deepEqual([...partiesOf(members)].find(([id]) => id === 'R000579'), ['R000579', 'D']);
    } finally {
      cleanup();
    }
  });

  it('falls back to name.last, then the last word of the display name', () => {
    const { dataDir, cleanup } = makeDataDir([], {
      X000001: { name: { official_full: 'Jane Q. Public', last: 'Public' }, latest_term: { type: 'sen', state: 'OH', party: 'Republican' } },
      X000002: { name: 'John Doe', latest_term: { type: 'sen', state: 'OH' } },
    });
    try {
      const members = readVoteMembers(dataDir);
      assert.equal(members.X000001[0], 'Public');
      assert.deepEqual(members.X000002, ['Doe', 'John Doe', '', 'OH']);
      assert.equal(partiesOf(members).has('X000002'), false);
    } finally {
      cleanup();
    }
  });

  it('is empty with no legislators directory', () => {
    assert.deepEqual(readVoteMembers(path.join(fs.realpathSync('/'), 'vfu-no-such-dir')), {});
  });
});

describe('writeVotesIndex', () => {
  it('writes index.json and one file per week, and reports their sizes', () => {
    const { dataDir, root, cleanup } = makeDataDir();
    try {
      const outDir = path.join(root, 'public', 'votes');
      const report = writeVotesIndex({ dataDir, outDir });
      assert.equal(report.votes, 2);
      assert.equal(report.rollCalls, 1);
      assert.equal(report.weeks, 1);
      const rows = JSON.parse(fs.readFileSync(path.join(outDir, 'index.json'), 'utf8'));
      assert.equal(rows.length, 2);
      assert.ok(fs.existsSync(path.join(outDir, 'weeks', '0.json')));
      // Only members on a roll: Sanders is on a voice vote, the other file on none.
      const members = JSON.parse(fs.readFileSync(path.join(outDir, 'members.json'), 'utf8'));
      assert.deepEqual(Object.keys(members).sort(), ['A000055', 'R000579']);
      assert.match(formatVotesReport(report), /2 votes \(1 roll calls\)/);
    } finally {
      cleanup();
    }
  });

  it('clears week files left by a previous run', () => {
    const { dataDir, root, cleanup } = makeDataDir();
    try {
      const outDir = path.join(root, 'public', 'votes');
      fs.mkdirSync(path.join(outDir, 'weeks'), { recursive: true });
      fs.writeFileSync(path.join(outDir, 'weeks', '9.json'), '{}');
      writeVotesIndex({ dataDir, outDir });
      assert.deepEqual(fs.readdirSync(path.join(outDir, 'weeks')), ['0.json']);
    } finally {
      cleanup();
    }
  });

  it('throws over either budget, after writing', () => {
    const { dataDir, root, cleanup } = makeDataDir();
    try {
      const outDir = path.join(root, 'public', 'votes');
      assert.throws(() => writeVotesIndex({ dataDir, outDir, indexBudget: 1 }), /votes index is/);
      assert.ok(fs.existsSync(path.join(outDir, 'index.json')));
      assert.throws(() => writeVotesIndex({ dataDir, outDir, weekBudget: 1 }), /week file is/);
    } finally {
      cleanup();
    }
  });
});
