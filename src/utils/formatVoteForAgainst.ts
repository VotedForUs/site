import type { VoteFile } from '@votedforus/votes/types';

/**
 * The official affirmative and negative counts of a roll call, "215 - 214";
 * empty for a voice or unanimous-consent vote, which has no count.
 */
export function formatVoteForAgainst(vote: VoteFile): string {
  if (vote.kind !== 'roll-call') return '';
  return `${vote.officialCounts.affirmative} - ${vote.officialCounts.negative}`;
}
