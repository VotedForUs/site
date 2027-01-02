/**
 * @fileoverview How a vote is named and summed up in one line, wherever a
 * vote is shown on its own: the vote page, and a changelog row.
 */
import type { BillFile, VoteFile } from '@votedforus/votes/types';
import { getEditorialVoteAction } from './editorial.js';
import { actionOptionLabel } from './legislatorVoteDisplay.js';
import { proceduralVoteKindFromRecordType } from './voteCastKind.js';
import { isFinalChamberVote } from './votesData.js';

/**
 * What the vote decided: editorial wording if the site has it, else the
 * chamber's question (roll call) or action text (voice or consent).
 *
 * @param vote - The vote
 * @returns Its title
 */
export function voteTitle(vote: VoteFile): string {
  return getEditorialVoteAction(vote.id) ?? (vote.kind === 'roll-call' ? vote.question : vote.actionText);
}

/**
 * "Senate · Roll #251 · Motion to Proceed Agreed to · Final chamber vote".
 *
 * @param vote - The vote
 * @param bill - Its bill, to say whether this was the chamber's final vote on it
 * @returns The line
 */
export function voteLine(vote: VoteFile, bill?: BillFile): string {
  const proc = proceduralVoteKindFromRecordType(vote.kind);
  return [
    vote.chamber === 'senate' ? 'Senate' : 'House',
    vote.kind === 'roll-call' ? `Roll #${vote.rollNumber}` : proc ? actionOptionLabel('Yea', proc) : null,
    vote.kind === 'roll-call' ? vote.result : vote.outcome === 'passed' ? 'Passed' : 'Rejected',
    isFinalChamberVote(bill, vote) ? 'Final chamber vote' : null,
  ].filter(Boolean).join(' · ');
}
