/**
 * @fileoverview A member's card for one vote, resolved from the v3 vote data
 * (`loadVotesData`). Used by the social-card capture page, the resolver
 * component, and the fixture generator — everything that draws a real card.
 *
 * The member's party, state and district come from the roster seat held on
 * the day of the vote, as on the vote page, not from today's legislator file.
 */
import type { VotesData } from './votesData.js';
import { castsOf, loadVotesData, rosterFor, voteDay } from './votesData.js';
import { getBestBillTitle } from './billTitle.js';
import { getEditorialVoteAction } from './editorial.js';
import { displayCast } from './memberCastsForDisplay.js';
import { memberTitle } from './voteRollRows.js';
import { partyName } from './partyName.js';
import {
  buildLegislatorVoteView,
  type ResolveLegislatorVoteResult,
} from './legislatorVoteView.js';

/**
 * Resolve one member's card for one vote.
 *
 * @param params - The vote id and the member's bioguide id
 * @param data - Vote data; defaults to the site's (`loadVotesData()`)
 * @returns The card's view, or why there is none
 */
export async function resolveLegislatorVoteViewFromFiles(
  params: { voteId: string; bioguideId: string },
  data: VotesData = loadVotesData(),
): Promise<ResolveLegislatorVoteResult> {
  const { voteId, bioguideId } = params;
  const vote = data.voteById.get(voteId);
  const billId = vote ? data.billOfVote.get(voteId) : undefined;
  const bill = billId ? data.bills.get(billId) : undefined;
  const cast = vote ? castsOf(data, vote).find(([id]) => id === bioguideId)?.[1] : undefined;
  if (!vote || !bill || !cast) return { ok: false, reason: 'vote-not-found' };

  const leg = data.legislators.get(bioguideId);
  if (!leg) return { ok: false, reason: 'legislator-not-found' };
  const seat = rosterFor(data, vote).seatOn(bioguideId, vote.date);

  const question = getEditorialVoteAction(vote.id)
    ?? (vote.kind === 'roll-call' ? vote.question : vote.actionText);
  return {
    ok: true,
    view: buildLegislatorVoteView(voteId, bioguideId, {
      bioguideId,
      voteId,
      vote: displayCast(cast),
      billId: bill.id,
      billType: bill.type,
      billNumber: String(bill.number),
      billTitle: getBestBillTitle(bill),
      actionDate: voteDay(vote),
      rollNumber: vote.kind === 'roll-call' ? vote.rollNumber : 0,
      chamber: vote.chamber,
      question,
      recordType: vote.kind,
    }, {
      nameTitle: `${memberTitle(vote.chamber, seat)} ${leg.displayName}`,
      party: partyName(seat?.party ?? leg.party),
      state: seat?.state ?? leg.state,
      district: seat?.district ?? leg.district,
      type: vote.chamber === 'senate' ? 'sen' : 'rep',
      imageUrl: leg.portrait.file ? `/images/legislators/${bioguideId}.jpg` : '',
    }),
  };
}

/**
 * Everyone with a cast on a vote who has a legislator file — the members a
 * card can be drawn for.
 *
 * @param voteId - Vote id
 * @param data - Vote data; defaults to the site's
 * @returns Bioguide ids, sorted
 */
export function listVoteMembersFromFiles(voteId: string, data: VotesData = loadVotesData()): string[] {
  const vote = data.voteById.get(voteId);
  if (!vote) return [];
  return castsOf(data, vote)
    .map(([id]) => id)
    .filter((id) => data.legislators.has(id))
    .sort();
}
