/**
 * Every URL the site builds for a vote, a bill or a member.
 *
 * Pages are addressed by the permanent ids `vfu votes-sync` gives them:
 *
 *   /votes/{voteId}                 119-s-1-3, 119-s-20251008-s254-uc
 *   /bills/{billId}                 119-hr-1
 *   /members/{bioguide}             A000055
 *
 * A vote id no longer names its bill, so anything that links a vote to its
 * bill takes the bill id as well; index rows carry it as `b`.
 */
import { withBaseUrl } from './withBaseUrl.js';

/** A vote id: `{congress}-{h|s}-{session}-{roll}` or `{congress}-{h|s}-{yyyymmdd}-{subject}-{vv|uc}[-n]`. */
const VOTE_ID = /^\d+-[hs]-(?:\d+-\d+|\d{8}-[a-z0-9-]+-(?:vv|uc)(?:-\d+)?)$/;
/** A bill id: `{congress}-{type}-{number}`. */
const BILL_ID = /^\d+-[a-z]+-\d+$/;
const BIOGUIDE = /^[A-Za-z0-9]+$/;

export function isVoteId(id: string): boolean {
  return VOTE_ID.test(id);
}

export function isBillId(id: string): boolean {
  return BILL_ID.test(id);
}

/** `/bills/119-hr-1` */
export function billPath(billId: string, base = '/'): string {
  return withBaseUrl(`/bills/${billId}`, base);
}

/** `/votes/119-s-1-3` */
export function votePath(voteId: string, base = '/'): string {
  return withBaseUrl(`/votes/${voteId}`, base);
}

/** The vote page with one member's card open: `/votes/119-s-1-3?member=A000055`. */
export function voteCardPath(voteId: string, bioguideId: string, base = '/'): string {
  return `${votePath(voteId, base)}?member=${encodeURIComponent(bioguideId)}`;
}

/** The member a vote-card link opens, or null. */
export function parseVoteCardMember(href: string): string | null {
  const member = queryOf(href).get('member');
  return member && BIOGUIDE.test(member) ? member : null;
}

/** A shared card's page, which carries the card image for link previews: `/votes/119-s-1-3/A000055`. */
export function voteSharePath(voteId: string, bioguideId: string, base = '/'): string {
  return withBaseUrl(`/votes/${voteId}/${bioguideId}`, base);
}

/** The vote and member a share path names, or null. */
export function parseVoteSharePath(pathname: string): { voteId: string; bioguideId: string } | null {
  const match = /\/votes\/([a-z0-9-]+)\/([A-Za-z0-9]+)\/?$/.exec(pathname);
  return match && VOTE_ID.test(match[1]) ? { voteId: match[1], bioguideId: match[2] } : null;
}

/**
 * The URL a member's vote card is shared at: the share page when share pages
 * are built for its bill, else the vote page with the card open.
 */
export function voteShareUrl(
  voteId: string,
  bioguideId: string,
  options: { origin: string; stubs: boolean; base?: string },
): string {
  const origin = options.origin.replace(/\/$/, '');
  const base = options.base ?? '/';
  return `${origin}${options.stubs ? voteSharePath(voteId, bioguideId, base) : voteCardPath(voteId, bioguideId, base)}`;
}

/** Whether a share-page scope (`*`, or bill ids separated by spaces) covers a bill. */
export function stubsCover(scope: string, billId: string): boolean {
  if (scope.trim() === '*') return true;
  return scope.split(/\s+/).includes(billId);
}

/** `/members/A000055` */
export function memberPath(bioguideId: string, base = '/'): string {
  return withBaseUrl(`/members/${bioguideId}`, base);
}

/** A member's page opened on one bill: `/members/A000055?bill=119-hr-1`. */
export function memberBillPath(bioguideId: string, billId: string, base = '/'): string {
  return `${memberPath(bioguideId, base)}?bill=${billId}`;
}

/** A member's page opened on one vote of one bill: `…?bill=119-hr-1&vote=119-h-1-184`. */
export function memberVotePath(bioguideId: string, billId: string, voteId: string, base = '/'): string {
  return `${memberBillPath(bioguideId, billId, base)}&vote=${voteId}`;
}

/** The member and bill a member-bill link names, or null (also null when it names a vote). */
export function parseMemberBillPath(href: string): { bioguideId: string; billId: string } | null {
  const parsed = parseMemberQuery(href);
  return parsed && parsed.voteId == null ? { bioguideId: parsed.bioguideId, billId: parsed.billId } : null;
}

/** The member, bill and vote a member-vote link names, or null. */
export function parseMemberVotePath(href: string): { bioguideId: string; billId: string; voteId: string } | null {
  const parsed = parseMemberQuery(href);
  return parsed && parsed.voteId != null
    ? { bioguideId: parsed.bioguideId, billId: parsed.billId, voteId: parsed.voteId }
    : null;
}

function queryOf(href: string): URLSearchParams {
  const start = href.indexOf('?');
  const end = href.indexOf('#');
  return new URLSearchParams(start < 0 ? '' : href.slice(start + 1, end < 0 ? undefined : end));
}

function parseMemberQuery(href: string): { bioguideId: string; billId: string; voteId: string | null } | null {
  const member = /\/members\/([A-Za-z0-9]+)\/?(?:[?#]|$)/.exec(href);
  if (!member) return null;
  const query = queryOf(href);
  const billId = query.get('bill') ?? '';
  if (!BILL_ID.test(billId)) return null;
  const vote = query.get('vote');
  return { bioguideId: member[1], billId, voteId: vote && VOTE_ID.test(vote) ? vote : null };
}
