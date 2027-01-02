/**
 * The URL helpers. These are the only place a vote, bill or member path is
 * assembled, so the shapes are asserted here rather than in every caller.
 */
import { describe, it } from 'node:test';
import { strict as assert } from 'node:assert';
import {
  billPath,
  isBillId,
  isVoteId,
  memberBillPath,
  memberPath,
  memberVotePath,
  parseMemberBillPath,
  parseMemberVotePath,
  parseVoteCardMember,
  parseVoteSharePath,
  stubsCover,
  voteCardPath,
  votePath,
  voteSharePath,
  voteShareUrl,
} from './voteLinks.js';

describe('ids', () => {
  it('knows roll-call and voice/consent vote ids', () => {
    assert.ok(isVoteId('119-s-1-3'));
    assert.ok(isVoteId('119-h-2-184'));
    assert.ok(isVoteId('119-s-20251008-s254-uc'));
    assert.ok(isVoteId('119-h-20250306-hr1968-vv-2'));
    assert.ok(!isVoteId('119-HR-2616-184'), 'a v2 id is not a vote id');
    assert.ok(!isVoteId('119-hr-1'));
  });

  it('knows bill ids', () => {
    assert.ok(isBillId('119-hr-1'));
    assert.ok(isBillId('119-sjres-18'));
    assert.ok(!isBillId('119-HR-1'));
    assert.ok(!isBillId('119-s-1-3'));
  });
});

describe('page paths', () => {
  it('addresses votes and bills by id', () => {
    assert.equal(votePath('119-s-1-3'), '/votes/119-s-1-3');
    assert.equal(billPath('119-hr-1'), '/bills/119-hr-1');
    assert.equal(memberPath('A000055'), '/members/A000055');
  });

  it('honours the base URL', () => {
    assert.equal(votePath('119-s-1-3', '/site/'), '/site/votes/119-s-1-3');
    assert.equal(billPath('119-hr-1', '/site'), '/site/bills/119-hr-1');
  });
});

describe('vote cards', () => {
  it('opens a member card on the vote page', () => {
    const href = voteCardPath('119-s-1-3', 'S000033');
    assert.equal(href, '/votes/119-s-1-3?member=S000033');
    assert.equal(parseVoteCardMember(href), 'S000033');
  });

  it('ignores a member that is not a bioguide id', () => {
    assert.equal(parseVoteCardMember('/votes/119-s-1-3?member=%3Cscript%3E'), null);
    assert.equal(parseVoteCardMember('/votes/119-s-1-3'), null);
  });

  it('round-trips a share path', () => {
    const href = voteSharePath('119-s-20251008-s254-uc', 'S000033');
    assert.equal(href, '/votes/119-s-20251008-s254-uc/S000033');
    assert.deepEqual(parseVoteSharePath(href), { voteId: '119-s-20251008-s254-uc', bioguideId: 'S000033' });
    assert.deepEqual(parseVoteSharePath(`${href}/`), { voteId: '119-s-20251008-s254-uc', bioguideId: 'S000033' });
    assert.equal(parseVoteSharePath('/votes/119-s-1-3'), null);
  });

  it('shares the share page when stubs are built, else the card link', () => {
    const origin = 'https://votedfor.us/';
    assert.equal(
      voteShareUrl('119-s-1-3', 'S000033', { origin, stubs: true }),
      'https://votedfor.us/votes/119-s-1-3/S000033',
    );
    assert.equal(
      voteShareUrl('119-s-1-3', 'S000033', { origin, stubs: false }),
      'https://votedfor.us/votes/119-s-1-3?member=S000033',
    );
  });

  it('scopes share pages by bill id', () => {
    assert.ok(stubsCover('*', '119-hr-1'));
    assert.ok(stubsCover('119-s-5 119-hr-1', '119-hr-1'));
    assert.ok(!stubsCover('119-s-5', '119-hr-1'));
    assert.ok(!stubsCover('', '119-hr-1'));
  });
});

describe('member links', () => {
  it('round-trips a member bill link', () => {
    const href = memberBillPath('A000055', '119-hr-1');
    assert.equal(href, '/members/A000055?bill=119-hr-1');
    assert.deepEqual(parseMemberBillPath(href), { bioguideId: 'A000055', billId: '119-hr-1' });
    assert.equal(parseMemberVotePath(href), null, 'a bill link names no vote');
  });

  it('round-trips a member vote link', () => {
    const href = memberVotePath('A000055', '119-hr-1', '119-h-1-184');
    assert.equal(href, '/members/A000055?bill=119-hr-1&vote=119-h-1-184');
    assert.deepEqual(parseMemberVotePath(href), { bioguideId: 'A000055', billId: '119-hr-1', voteId: '119-h-1-184' });
    assert.equal(parseMemberBillPath(href), null, 'a vote link is not a bill link');
  });

  it('rejects a link without a valid bill id', () => {
    assert.equal(parseMemberBillPath('/members/A000055?bill=119-HR-1'), null);
    assert.equal(parseMemberBillPath('/members/A000055'), null);
  });
});
