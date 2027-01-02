/**
 * One row of a vote's roll: who, the seat they held that day, and their cast.
 */
import type { LegislatorFile, Seat } from '@votedforus/votes/types';
import type { VoteRollRow } from './voteRollSortOrders.js';
import { partyName } from './partyName.js';

/** "Sen.", "Rep." or "Del.", from the seat held that day (latest chamber when unknown). */
export function memberTitle(chamber: string, seat?: Pick<Seat, 'votingMember'>): string {
  if (chamber === 'senate') return 'Sen.';
  return seat && !seat.votingMember ? 'Del.' : 'Rep.';
}

/**
 * @param bioguideId - The member
 * @param voteCast - Their cast, as the site shows it
 * @param leg - Their legislator file
 * @param seat - The seat they held on the vote's date, from the chamber roster
 * @param chamber - `house` or `senate`
 */
export function toVoteRollRow(
  bioguideId: string,
  voteCast: string,
  leg: LegislatorFile | undefined,
  seat: Seat | undefined,
  chamber: string,
): VoteRollRow {
  const state = seat?.state ?? leg?.state ?? '';
  const district = seat?.district ?? (leg?.chamber === 'house' ? leg?.district : undefined);
  // A senator's seat reads as the state; the roster records class, not seniority.
  const stateDistrict =
    chamber === 'senate' ? (state || bioguideId) : `${state}${district != null ? `-${district}` : ''}`;
  const name = leg?.displayName ?? bioguideId;
  return {
    bioguideId,
    stateDistrict,
    name,
    nameTitle: `${memberTitle(chamber, seat)} ${name}`,
    lastName: leg?.lastName ?? '',
    party: partyName(seat?.party ?? leg?.party ?? ''),
    vote: voteCast,
  };
}
