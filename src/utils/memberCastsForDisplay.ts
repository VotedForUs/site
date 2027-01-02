/**
 * How a member's cast reads on the site.
 *
 * A roll call's casts are shown as the chamber recorded them ("Yea", "Aye",
 * "Not Voting", …). A voice or unanimous-consent vote has no member list:
 * `vfu votes-sync` gives every voting member seated that day the status
 * `noRecordedObjection`, and the site shows that as a Yea, labelled with how
 * the chamber decided ("Yea by consent"), as it did before v3.
 */
import type { VoteFile } from '@votedforus/votes/types';
import { NO_RECORDED_OBJECTION, castsOf, type VotesData } from './votesData.js';

/** The cast shown for each voting member seated on a voice or consent vote. */
export const DISPLAY_CAST_CONSENT_YEA = 'Yea';

/**
 * @param cast - A cast from {@link castsOf}
 * @returns The cast as the site shows it
 */
export function displayCast(cast: string): string {
  return cast === NO_RECORDED_OBJECTION ? DISPLAY_CAST_CONSENT_YEA : cast;
}

/** Whether a vote has no member list, so its casts come from the roster. */
export function isConsentMembershipVote(vote: Pick<VoteFile, 'kind'>): boolean {
  return vote.kind !== 'roll-call';
}

/**
 * Per-member casts for vote rolls, cards and the member drill-down.
 *
 * @returns Bioguide id → display cast
 */
export function memberCastsForDisplay(data: VotesData, vote: VoteFile): Record<string, string> {
  const casts: Record<string, string> = {};
  for (const [id, cast] of castsOf(data, vote)) casts[id] = displayCast(cast);
  return casts;
}
