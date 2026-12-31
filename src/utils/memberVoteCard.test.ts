import { describe, it } from 'node:test';
import { strict as assert } from 'node:assert';
import { cardFieldsFromProps, memberVoteCardFields, rollVoteCardFields } from './memberVoteCard.js';

describe('memberVoteCardFields', () => {
  it('shares the in-place card URL and keeps nav on the member page', () => {
    const fields = memberVoteCardFields({
      voteId: '119-h-1-184',
      billId: '119-hr-2616',
      bioguideId: 'R000579',
      voteCast: 'Nay',
      voteTitle: 'On Passage',
      billTitle: 'A short bill',
      nameTitle: 'Rep. Patrick Ryan (NY-18)',
      party: 'Democrat',
      stateName: 'New York',
      chamber: 'rep',
      state: 'NY',
      district: 18,
      prevVoteId: '119-h-1-183',
      nextVoteId: null,
      shareOrigin: 'https://votedfor.us',
    });
    assert.equal(fields.shareUrl, 'https://votedfor.us/votes/119-h-1-184?member=R000579');
    assert.equal(fields.voteId, '119-h-1-184');
    assert.equal(fields.prevHref, '/members/R000579?bill=119-hr-2616&vote=119-h-1-183');
    assert.equal(fields.nextHref, null);
    assert.equal(fields.closeHref, '/members/R000579?bill=119-hr-2616');
    assert.equal(fields.identity, undefined);
    assert.equal(fields.actionLabel, 'Nay');
    assert.equal(fields.schemaActionOption, 'Nay');
    assert.equal(fields.voteVerb, 'voted');
    assert.doesNotMatch(fields.shareUrl, /\bUC\b|\bvv\b/i);
  });

  it('names a consent vote Yea and puts the kind in the visible label', () => {
    const fields = memberVoteCardFields({
      voteId: '119-s-20250401-s306-uc',
      billId: '119-s-306',
      bioguideId: 'S000033',
      voteCast: 'Yea',
      recordType: 'unanimous-consent',
      voteTitle: 'Pass with Unanimous Consent',
      billTitle: 'Fire Ready Nation Act of 2025',
      nameTitle: 'Sen. Bernard Sanders (VT)',
      party: 'Independent',
      stateName: 'Vermont',
      chamber: 'sen',
      state: 'VT',
      shareOrigin: 'https://votedfor.us/',
    });
    assert.equal(fields.actionLabel, 'Unanimous Consent');
    assert.equal(fields.schemaActionOption, 'Yea');
    assert.equal(fields.schemaDescription, 'Unanimous Consent');
    assert.equal(fields.voteVerb, 'joined');
    assert.doesNotMatch(JSON.stringify(fields), /\bUC\b|\bvv\b/);
  });
});

describe('rollVoteCardFields', () => {
  const input = {
    voteId: '119-s-1-3',
    billId: '119-hr-1',
    bioguideId: 'A000382',
    voteCast: 'Nay',
    voteTitle: 'On the Motion to Proceed H.R. 1',
    billTitle: 'One Big Beautiful Bill Act',
    nameTitle: 'Sen. Angela D. Alsobrooks (MD)',
    party: 'Democrat',
    stateName: 'Maryland',
    chamber: 'sen' as const,
    state: 'MD',
    imageUrl: '/images/legislators/A000382.jpg',
    prevBioguideId: 'V000128',
    nextBioguideId: null,
    shareOrigin: 'https://votedfor.us',
  };

  it('steps through the roll and closes back to it', () => {
    const fields = rollVoteCardFields(input);
    assert.equal(fields.prevHref, '/votes/119-s-1-3?member=V000128');
    assert.equal(fields.nextHref, null);
    assert.equal(fields.closeHref, '/votes/119-s-1-3');
    assert.equal(fields.shareUrl, 'https://votedfor.us/votes/119-s-1-3?member=A000382');
  });

  it('carries the member, because on a roll the card changes hands', () => {
    assert.deepEqual(rollVoteCardFields(input).identity, {
      bioguideId: 'A000382',
      displayName: 'Sen. Angela D. Alsobrooks',
      memberSubtitle: 'Democrat, Maryland Senator',
      party: 'Democrat',
      imageUrl: '/images/legislators/A000382.jpg',
      jobTitle: 'U.S. Senator',
      seat: 'MD',
    });
  });

  it('names the vote and the bill its microdata is about, so a refilled card is not left on the last one', () => {
    assert.deepEqual(rollVoteCardFields({ ...input, voteDate: '2025-01-09', billIdentifier: 'S. 1' }).microdata, {
      voteItemId: 'https://votedfor.us/votes/119-s-1-3',
      chamberName: 'Senate',
      voteDate: '2025-01-09',
      billItemId: `https://votedfor.us/bills/${input.billId}`,
      billUrl: `/bills/${input.billId}`,
      billIdentifier: 'S. 1',
    });
    // Nothing known, nothing claimed: no date, no label.
    const bare = rollVoteCardFields(input).microdata!;
    assert.equal(bare.voteDate, undefined);
    assert.equal(bare.billIdentifier, undefined);
  });

  it('names a representative’s seat by district, and an at-large seat by its state', () => {
    const rep = { ...input, chamber: 'rep' as const, state: 'NY', district: 12 };
    assert.deepEqual([rollVoteCardFields(rep).identity?.jobTitle, rollVoteCardFields(rep).identity?.seat], ['U.S. Representative', 'NY-12']);
    assert.equal(rollVoteCardFields({ ...rep, state: 'VT', district: 0 }).identity?.seat, 'VT at large');
    assert.equal(rollVoteCardFields(rep).microdata?.chamberName, 'House');
  });

  it('shares the stub where one was built for the vote’s bill, or for every cast', () => {
    for (const shareStubScope of ['*', '119-s-5 119-hr-1']) {
      assert.equal(
        rollVoteCardFields({ ...input, shareStubScope }).shareUrl,
        'https://votedfor.us/votes/119-s-1-3/A000382',
        shareStubScope,
      );
    }
    assert.equal(
      rollVoteCardFields({ ...input, shareStubScope: '119-s-5' }).shareUrl,
      'https://votedfor.us/votes/119-s-1-3?member=A000382',
    );
  });

  it('shares a URL under the deployment base', () => {
    assert.equal(
      rollVoteCardFields({ ...input, base: '/previews/pr-7/', shareStubScope: '*' }).shareUrl,
      'https://votedfor.us/previews/pr-7/votes/119-s-1-3/A000382',
    );
    assert.equal(
      rollVoteCardFields({ ...input, base: '/previews/pr-7/' }).shareUrl,
      'https://votedfor.us/previews/pr-7/votes/119-s-1-3?member=A000382',
    );
  });

  it('names the kind on a consent vote', () => {
    const fields = rollVoteCardFields({ ...input, voteCast: 'Yea', recordType: 'voice', imageUrl: null });
    assert.equal(fields.actionLabel, 'Voice Vote');
    assert.equal(fields.schemaActionOption, 'Yea');
    assert.equal(fields.identity?.imageUrl, null);
  });
});

describe('cardFieldsFromProps', () => {
  const props = {
    nameTitle: 'Sen. Bernard Sanders (VT)', party: 'Independent', stateName: 'Vermont', chamber: 'sen' as const,
    state: 'VT', imageUrl: '/images/legislators/S000033.jpg', voteCast: 'Nay', voteTitle: 'On the Joint Resolution',
    legislationIdentifier: 'S.J. Res. 3', legislationType: 'joint resolution', billTitle: 'A joint resolution',
    displayName: 'Sen. Bernard Sanders', memberSubtitle: 'Independent, Vermont Senator', voteVerb: 'voted',
    emoji: '👎', actionLabel: 'Nay', bioguideId: 'S000033',
  };

  it('passes the server’s strings through untouched — nothing is re-derived', () => {
    const fields = cardFieldsFromProps(props);
    assert.equal(fields.voteVerb, 'voted');
    assert.equal(fields.actionLabel, 'Nay');
    assert.equal(fields.emoji, '👎');
    assert.equal(fields.billTitle, 'A joint resolution');
    assert.deepEqual(fields.identity, {
      bioguideId: 'S000033', displayName: 'Sen. Bernard Sanders',
      memberSubtitle: 'Independent, Vermont Senator', party: 'Independent',
      imageUrl: '/images/legislators/S000033.jpg',
      jobTitle: 'U.S. Senator', seat: 'VT',
    });
  });

  it('is a card with nowhere to go: no share link, no prev, next or close', () => {
    const fields = cardFieldsFromProps(props);
    assert.deepEqual([fields.shareUrl, fields.prevHref, fields.nextHref, fields.closeHref], ['', null, null, '']);
  });

  it('prefers the schema fields a consent vote carries, and reads no portrait as none', () => {
    const fields = cardFieldsFromProps({
      ...props, imageUrl: '', actionLabel: 'Voice Vote', schemaActionOption: 'Yea', schemaDescription: 'Voice Vote',
    });
    assert.equal(fields.schemaActionOption, 'Yea');
    assert.equal(fields.schemaDescription, 'Voice Vote');
    assert.equal(fields.identity?.imageUrl, null);
    assert.equal(cardFieldsFromProps(props).schemaDescription, 'On the Joint Resolution');
  });
});
