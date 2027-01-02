/**
 * A real member's card, resolved from real `vfu votes-sync` output.
 */
import { describe, it } from 'node:test';
import { strict as assert } from 'node:assert';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readVotesData } from './votesData.js';
import {
  listVoteMembersFromFiles,
  resolveLegislatorVoteViewFromFiles,
} from './resolveLegislatorVoteViewFromFiles.js';

const FIXTURES = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../scripts/fixtures/votes');
const data = readVotesData(FIXTURES);

describe('resolveLegislatorVoteViewFromFiles', () => {
  it('resolves a senator’s roll call cast, with the seat held that day', async () => {
    const result = await resolveLegislatorVoteViewFromFiles({ voteId: '119-s-2-251', bioguideId: 'A000382' }, data);
    assert.ok(result.ok);
    const { view } = result;
    assert.equal(view.vote.cast, 'Yea');
    assert.equal(view.ids.billId, '119-sjres-197');
    assert.equal(view.bill.legislationIdentifier, 'S.J. Res. 197');
    assert.equal(view.legislator.chamber, 'sen');
    assert.match(view.legislator.nameTitle, /^Sen\. /);
    assert.equal(view.legislator.state, 'MD');
    assert.equal(view.legislator.party, 'Democrat');
    assert.equal(view.display.memberSubtitle, 'Democrat, Maryland Senator');
    assert.equal(view.vote.recordType, 'roll-call');
  });

  it('shows a consent vote as the site does, never the stored literal', async () => {
    const [member] = listVoteMembersFromFiles('119-s-20251008-s254-uc', data);
    const result = await resolveLegislatorVoteViewFromFiles({ voteId: '119-s-20251008-s254-uc', bioguideId: member }, data);
    assert.ok(result.ok);
    assert.equal(result.view.vote.cast, 'Yea');
    assert.notEqual(result.view.vote.recordType, 'roll-call');
  });

  it('is not found for an unknown vote, or a member with no cast on it', async () => {
    assert.deepEqual(await resolveLegislatorVoteViewFromFiles({ voteId: '119-s-9-9', bioguideId: 'A000382' }, data), { ok: false, reason: 'vote-not-found' });
    assert.deepEqual(await resolveLegislatorVoteViewFromFiles({ voteId: '119-s-2-251', bioguideId: 'Z999999' }, data), { ok: false, reason: 'vote-not-found' });
  });

  it('lists every senator on a full Senate roll', () => {
    assert.equal(listVoteMembersFromFiles('119-s-2-251', data).length, 100);
    assert.deepEqual(listVoteMembersFromFiles('nope', data), []);
  });
});
