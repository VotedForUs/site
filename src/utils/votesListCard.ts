/**
 * The vote card as the votes list opens it: one member's cast on one vote,
 * over the list, from the data the list already holds (the row, the member
 * lookup and the bill's title).
 *
 * The card face and share link are the vote roll's ({@link rollVoteCardFields});
 * only where previous, next and close lead differs: they stay on the list, at
 * the address the list gives for each member.
 */
import { rollVoteCardFields, type MemberVoteCardFields } from './memberVoteCard.js';
import { partyName } from './partyName.js';
import { stateNameFromCode } from './stateNames.js';
import { headshotPath } from './headshot-path.js';
import type { VoteListRow } from './votesList.js';
import type { PanelEntry } from './votesListView.js';

/** Seats whose House member is a delegate (or, for Puerto Rico, a resident commissioner): no floor vote. */
const NON_VOTING_SEATS = new Set(['DC', 'PR', 'GU', 'VI', 'AS', 'MP']);

/** "Sen.", "Rep." or "Del." — as the vote roll titles the same member. */
export function listMemberTitle(row: Pick<VoteListRow, 'c'>, entry: Pick<PanelEntry, 's'>): string {
  if (row.c === 'senate') return 'Sen.';
  return NON_VOTING_SEATS.has(entry.s) ? 'Del.' : 'Rep.';
}

/** Inputs for {@link listVoteCardFields}. */
export type ListVoteCardInput = {
  row: VoteListRow;
  entry: PanelEntry;
  /** The bill's display title; the bill id when it has not loaded. */
  billTitle: string;
  /** The bill's label ("H.R. 2616"), once the bills have loaded. */
  billIdentifier?: string;
  /** Members either side in the order the panel lists them. */
  prev?: string | null;
  next?: string | null;
  /** The list's address with this vote open and a member's card open, or without a card. */
  hrefFor: (bioguideId: string | null) => string;
  shareOrigin: string;
  shareStubScope?: string;
  base?: string;
};

/**
 * Card fields for one member's cast, opened over the votes list.
 *
 * @param input - The row, the member, their neighbours and the list's addresses
 * @returns Fields for `applyVoteCard`
 */
export function listVoteCardFields(input: ListVoteCardInput): MemberVoteCardFields {
  const { row, entry } = input;
  const base = input.base ?? '/';
  const fields = rollVoteCardFields({
    voteId: row.i,
    billId: row.b,
    bioguideId: entry.b,
    voteCast: entry.cast,
    recordType: row.k,
    voteTitle: row.q,
    billTitle: input.billTitle,
    billIdentifier: input.billIdentifier,
    voteDate: row.t ?? row.d,
    nameTitle: `${listMemberTitle(row, entry)} ${entry.full}`,
    party: partyName(entry.p),
    stateName: stateNameFromCode(entry.s),
    chamber: row.c === 'senate' ? 'sen' : 'rep',
    state: entry.s,
    district: row.c === 'house' ? entry.d : undefined,
    imageUrl: entry.img ? withBase(headshotPath(entry.b), base) : null,
    shareOrigin: input.shareOrigin,
    shareStubScope: input.shareStubScope,
    base,
  });
  return {
    ...fields,
    prevHref: input.prev ? input.hrefFor(input.prev) : null,
    nextHref: input.next ? input.hrefFor(input.next) : null,
    closeHref: input.hrefFor(null),
  };
}

/** A root-relative path under the site's base. */
function withBase(pathname: string, base: string): string {
  return `${base.replace(/\/$/, '')}${pathname}`;
}
