/**
 * A member's row on a roll, from the roster seat they held that day — on
 * real `vfu votes-sync` output.
 */
import { describe, it } from 'node:test';
import { strict as assert } from 'node:assert';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { RollCallVoteFile } from '@votedforus/votes/types';
import { readVotesData, rosterFor } from './votesData.js';
import { memberTitle, toVoteRollRow } from './voteRollRows.js';

const data = readVotesData(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../scripts/fixtures/votes'));
const senate = data.voteById.get('119-s-2-251') as RollCallVoteFile;
const house = data.voteById.get('119-h-2-123') as RollCallVoteFile;

const rowOn = (vote: RollCallVoteFile, bioguideId: string, cast: string) => toVoteRollRow(
  bioguideId, cast, data.legislators.get(bioguideId), rosterFor(data, vote).seatOn(bioguideId, vote.date), vote.chamber,
);

describe('toVoteRollRow', () => {
  it('gives a senator the state alone, and the party by name', () => {
    const row = rowOn(senate, 'A000382', 'Yea');
    assert.equal(row.stateDistrict, 'MD');
    assert.equal(row.party, 'Democrat');
    assert.match(row.nameTitle!, /^Sen\. Angela D\. Alsobrooks$/);
    assert.equal(row.vote, 'Yea');
  });

  it('gives a representative the state and district', () => {
    const row = rowOn(house, 'A000055', 'Yea');
    assert.equal(row.stateDistrict, 'AL-4');
    assert.equal(row.party, 'Republican');
    assert.equal(row.lastName, 'Aderholt');
  });

  it('every party on a real roll is named, in full', () => {
    const parties = new Set(Object.values(senate.positions).flat().map((id) => rowOn(senate, id, 'Yea').party));
    assert.deepEqual([...parties].sort(), ['Democrat', 'Independent', 'Republican']);
  });

  it('falls back to the bioguide id for someone with no legislator file', () => {
    const row = toVoteRollRow('Z999999', 'Nay', undefined, undefined, 'senate');
    assert.equal(row.name, 'Z999999');
    assert.equal(row.stateDistrict, 'Z999999');
  });
});

describe('memberTitle', () => {
  it('is Sen. in the Senate, Del. for a non-voting seat, and Rep. otherwise', () => {
    const seat = rosterFor(data, house).seatOn('H001103', house.date);
    assert.equal(memberTitle('senate'), 'Sen.');
    assert.equal(memberTitle('house', seat), 'Del.');
    assert.equal(memberTitle('house', { votingMember: true }), 'Rep.');
    assert.equal(memberTitle('house'), 'Rep.');
  });
});
