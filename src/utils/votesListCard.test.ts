import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { listMemberTitle, listVoteCardFields } from './votesListCard.js';
import type { VoteListRow } from './votesList.js';
import type { PanelEntry } from './votesListView.js';

const hrefFor = (b: string | null) => `/?vote=V${b ? `&member=${b}` : ''}`;

const uc: VoteListRow = {
  i: '119-s-20261211-sres954-uc', b: '119-sres-954', c: 'senate', q: 'Resolution agreed to in Senate by Unanimous Consent.',
  s: 'passed', d: '2026-12-11', w: 0, k: 'unanimous-consent',
};
const roll: VoteListRow = { i: '119-h-1-40', b: '119-hr-26', c: 'house', r: 40, q: 'On Passage', s: 'passed', d: '2025-01-22', w: 3 };
const welch: PanelEntry = { b: 'W000800', last: 'Welch', full: 'Peter Welch', p: 'D', s: 'VT', img: true, cast: 'Yea' };
const ryan: PanelEntry = { b: 'R000579', last: 'Ryan', full: 'Patrick Ryan', p: 'D', s: 'NY', d: 18, cast: 'Nay' };

describe('listMemberTitle', () => {
  it('titles senators, representatives and delegates as the roll does', () => {
    assert.equal(listMemberTitle({ c: 'senate' }, { s: 'VT' }), 'Sen.');
    assert.equal(listMemberTitle({ c: 'house' }, { s: 'NY' }), 'Rep.');
    assert.equal(listMemberTitle({ c: 'house' }, { s: 'DC' }), 'Del.');
  });
});

describe('listVoteCardFields', () => {
  it('describes a consent vote as joined by unanimous consent, with the senator and portrait', () => {
    const f = listVoteCardFields({ row: uc, entry: welch, billTitle: 'S.Res. 954', hrefFor, shareOrigin: 'https://votedfor.us' });
    assert.equal(f.voteId, uc.i);
    assert.equal(f.voteVerb, 'joined');
    assert.equal(f.voteTitle, uc.q);
    assert.equal(f.billTitle, 'S.Res. 954');
    assert.equal(f.identity?.bioguideId, 'W000800');
    assert.equal(f.identity?.displayName, 'Sen. Peter Welch', 'titled as on the roll');
    assert.match(f.identity?.memberSubtitle ?? '', /Vermont/);
    assert.equal(f.identity?.imageUrl, '/images/legislators/W000800.jpg');
    assert.equal(f.shareUrl, `https://votedfor.us/votes/${uc.i}?member=W000800`);
  });

  it('keeps previous, next and close on the list', () => {
    const f = listVoteCardFields({ row: roll, entry: ryan, billTitle: 'H.R. 26', prev: 'A000055', next: null, hrefFor, shareOrigin: 'https://votedfor.us' });
    assert.equal(f.prevHref, '/?vote=V&member=A000055');
    assert.equal(f.nextHref, null);
    assert.equal(f.closeHref, '/?vote=V');
    assert.equal(f.voteVerb, 'voted');
    assert.equal(f.actionLabel, 'Nay');
    assert.equal(f.identity?.imageUrl, null, 'no portrait held');
    assert.match(f.identity?.memberSubtitle ?? '', /New York/);
  });

  it('puts the portrait under the site base', () => {
    const f = listVoteCardFields({ row: uc, entry: welch, billTitle: '', hrefFor, shareOrigin: 'https://x.test', base: '/site/' });
    assert.equal(f.identity?.imageUrl, '/site/images/legislators/W000800.jpg');
  });
});
