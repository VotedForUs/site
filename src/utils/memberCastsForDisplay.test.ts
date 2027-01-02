/**
 * Member casts as the site shows them, on real `vfu votes-sync` output.
 */
import { describe, it } from 'node:test';
import { strict as assert } from 'node:assert';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { RollCallVoteFile } from '@votedforus/votes/types';
import { NO_RECORDED_OBJECTION, readVotesData } from './votesData.js';
import {
  DISPLAY_CAST_CONSENT_YEA,
  displayCast,
  isConsentMembershipVote,
  memberCastsForDisplay,
} from './memberCastsForDisplay.js';

const data = readVotesData(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../scripts/fixtures/votes'));
const roll = data.voteById.get('119-s-2-251') as RollCallVoteFile;
const consent = data.voteById.get('119-s-20251008-s254-uc')!;

describe('displayCast', () => {
  it('shows no recorded objection as a Yea by consent, and any recorded cast as it is', () => {
    assert.equal(displayCast(NO_RECORDED_OBJECTION), DISPLAY_CAST_CONSENT_YEA);
    for (const cast of ['Yea', 'Nay', 'Present', 'Not Voting', 'Aye', 'No']) assert.equal(displayCast(cast), cast);
  });
});

describe('isConsentMembershipVote', () => {
  it('is every vote that is not a roll call', () => {
    assert.equal(isConsentMembershipVote(roll), false);
    assert.equal(isConsentMembershipVote(consent), true);
  });
});

describe('memberCastsForDisplay', () => {
  it('is each member’s recorded position on a roll call', () => {
    const casts = memberCastsForDisplay(data, roll);
    for (const [cast, ids] of Object.entries(roll.positions)) {
      for (const id of ids) assert.equal(casts[id], cast);
    }
    assert.equal(Object.keys(casts).length, Object.values(roll.positions).flat().length);
  });

  it('is a Yea by consent for every senator seated on a consent vote, and nothing else', () => {
    const casts = memberCastsForDisplay(data, consent);
    assert.equal(Object.keys(casts).length, 100);
    assert.ok(Object.values(casts).every((cast) => cast === DISPLAY_CAST_CONSENT_YEA));
  });
});
