/**
 * Grouping a member's votes into the bills they voted on, from real
 * `vfu votes-sync` output (`scripts/fixtures/votes`).
 */
import { describe, it } from 'node:test';
import { strict as assert } from 'node:assert';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { RollCallVoteFile } from '@votedforus/votes/types';
import { groupMemberBills, memberVoteEntries, type MemberVoteEntry } from './memberRecord.js';
import { castsOf, readVotesData } from './votesData.js';

const FIXTURES = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'scripts', 'fixtures', 'votes');
const data = readVotesData(FIXTURES);

const entry = (over: Partial<MemberVoteEntry> = {}): MemberVoteEntry => ({
  voteId: '119-h-2-123',
  billId: '119-hres-1175',
  identifier: 'H. Res. 1175',
  billTitle: 'Providing for consideration',
  date: '2026-04-17',
  cast: 'Yea',
  kind: 'roll-call',
  ...over,
});

describe('memberVoteEntries', () => {
  it('lists a senator\'s casts oldest first, a consent vote as Yea', () => {
    const vote = data.voteById.get('119-s-2-251') as RollCallVoteFile;
    // Seated for both: not every senator on the 2026 roll was seated in October 2025.
    const consent = new Set(castsOf(data, data.voteById.get('119-s-20251008-s254-uc')!).map(([id]) => id));
    const senator = vote.positions.Nay.find(id => consent.has(id))!;
    const entries = memberVoteEntries(data, senator);
    assert.deepEqual(entries.map(e => [e.voteId, e.billId, e.cast, e.kind]), [
      ['119-s-20251008-s254-uc', '119-s-254', 'Yea', 'unanimous-consent'],
      ['119-s-2-251', '119-sjres-197', 'Nay', 'roll-call'],
    ]);
    assert.equal(entries[1].identifier, 'S.J. Res. 197');
    assert.ok(entries[1].billTitle);
  });

  it('never shows a senator a House roll', () => {
    const vote = data.voteById.get('119-s-2-251') as RollCallVoteFile;
    assert.ok(memberVoteEntries(data, vote.positions.Yea[0]).every(e => !e.voteId.startsWith('119-h-')));
  });

  it('is empty for a member with no casts', () => {
    assert.deepEqual(memberVoteEntries(data, 'X000000'), []);
  });
});

describe('groupMemberBills', () => {
  it('counts every vote the member cast on a bill', () => {
    const bills = groupMemberBills([entry(), entry({ voteId: '119-h-2-124' })]);
    assert.equal(bills.length, 1);
    assert.equal(bills[0].votes, 2);
  });

  it('dates a bill by their most recent vote, and tags it with that cast and its kind', () => {
    const bills = groupMemberBills([
      entry({ cast: 'Nay' }),
      entry({ voteId: '119-h-20260501-hr1-vv', date: '2026-05-01', cast: 'Yea', kind: 'voice' }),
    ]);
    assert.equal(bills[0].date, '2026-05-01');
    assert.equal(bills[0].cast, 'Yea');
    assert.equal(bills[0].kind, 'voice');
  });

  it('orders the bills newest first', () => {
    const bills = groupMemberBills([
      entry({ billId: '119-hr-1', date: '2026-01-01' }),
      entry({ billId: '119-hr-2', date: '2026-03-01' }),
    ]);
    assert.deepEqual(bills.map(b => b.billId), ['119-hr-2', '119-hr-1']);
  });

  it('is empty for a member with no votes', () => {
    assert.deepEqual(groupMemberBills([]), []);
  });
});
