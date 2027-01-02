/**
 * A member's record: the bills they voted on, newest first, each with their
 * most recent cast on it and how many of its votes they cast on.
 */
import type { VoteFile } from '@votedforus/votes/types';
import type { MemberBill } from '../components/MemberRecord.astro';
import { getBestBillTitle } from './billTitle.js';
import { formatLegislationIdentifier } from './billLegislationFormat.js';
import { displayCast } from './memberCastsForDisplay.js';
import { memberCasts, voteDay, type VotesData } from './votesData.js';

/** One of a member's casts, with the bill it was on. */
export type MemberVoteEntry = {
  voteId: string;
  billId: string;
  identifier: string;
  billTitle: string;
  /** The day of the vote, YYYY-MM-DD. */
  date: string;
  /** The cast as the site shows it. */
  cast: string;
  /** The vote's kind, shown with a consent cast. */
  kind: VoteFile['kind'];
};

/**
 * Every cast a member made on a vote the site shows, oldest first.
 */
export function memberVoteEntries(data: VotesData, bioguideId: string): MemberVoteEntry[] {
  const titles = new Map<string, { identifier: string; title: string }>();
  const entries: MemberVoteEntry[] = [];
  for (const [voteId, cast] of memberCasts(data).get(bioguideId) ?? []) {
    const vote = data.voteById.get(voteId);
    const billId = data.billOfVote.get(voteId);
    const bill = billId ? data.bills.get(billId) : undefined;
    if (!vote || !billId || !bill) continue;
    let named = titles.get(billId);
    if (!named) {
      named = { identifier: formatLegislationIdentifier(bill.type, String(bill.number)), title: getBestBillTitle(bill) };
      titles.set(billId, named);
    }
    entries.push({
      voteId,
      billId,
      identifier: named.identifier,
      billTitle: named.title,
      date: voteDay(vote),
      cast: displayCast(cast),
      kind: vote.kind,
    });
  }
  return entries;
}

/**
 * One row per bill, newest first; each carries the member's cast on their
 * latest vote on it.
 *
 * @param entries - Oldest first, as {@link memberVoteEntries} returns them
 */
export function groupMemberBills(entries: MemberVoteEntry[]): MemberBill[] {
  const byBill = new Map<string, MemberBill>();
  for (const entry of entries) {
    const existing = byBill.get(entry.billId);
    if (!existing) {
      byBill.set(entry.billId, {
        billId: entry.billId,
        identifier: entry.identifier,
        title: entry.billTitle,
        date: entry.date,
        cast: entry.cast,
        kind: entry.kind,
        votes: 1,
      });
      continue;
    }
    existing.votes += 1;
    if (entry.date >= existing.date) {
      existing.date = entry.date;
      existing.cast = entry.cast;
      existing.kind = entry.kind;
    }
  }
  return [...byBill.values()].sort((a, b) =>
    a.date === b.date ? a.billId.localeCompare(b.billId) : (a.date < b.date ? 1 : -1));
}
