/**
 * Limits for small development builds. `BILLS_PER_TYPE_LIMIT` builds pages
 * for the first N bills of each type (and their votes); `LEGISLATORS_LIMIT`
 * the first N member pages. Unset, everything is built.
 *
 * The finder and votes indexes always cover everything; only pages are limited.
 */
import type { VoteFile } from '@votedforus/votes/types';
import type { VotesData } from './utils/votesData.js';

export const BILLS_PER_TYPE_LIMIT: number | undefined =
  process.env.BILLS_PER_TYPE_LIMIT ? Number(process.env.BILLS_PER_TYPE_LIMIT) : undefined;

export const LEGISLATORS_LIMIT: number | undefined =
  process.env.LEGISLATORS_LIMIT ? Number(process.env.LEGISLATORS_LIMIT) : undefined;

/** Ids of the bills whose pages are built: all, or the first N of each type by id. */
export function builtBillIds(data: VotesData, limit = BILLS_PER_TYPE_LIMIT): Set<string> {
  const ids = [...data.bills.keys()].sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
  if (!limit) return new Set(ids);
  const countByType = new Map<string, number>();
  return new Set(ids.filter((id) => {
    const type = data.bills.get(id)!.type;
    const count = countByType.get(type) ?? 0;
    if (count >= limit) return false;
    countByType.set(type, count + 1);
    return true;
  }));
}

/** Votes whose pages are built: those on a built bill. */
export function builtVotes(data: VotesData, limit = BILLS_PER_TYPE_LIMIT): VoteFile[] {
  const bills = builtBillIds(data, limit);
  return data.votes.filter((v) => bills.has(data.billOfVote.get(v.id) ?? ''));
}
