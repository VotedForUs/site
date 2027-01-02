/**
 * Fields for the in-place vote dialog, and the function that writes them.
 *
 * The dialog opens in two places: over a member's record (their votes on one
 * bill) and over a vote's roll (every member's cast on it). The card face is
 * the same; what differs is where prev, next and close lead, and whether the
 * member's identity has to be written too — on a member's page it is already
 * in the markup, on a roll it changes with every row.
 */
import { buildLegislatorVoteDisplay, memberOffice, memberSeat } from './legislatorVoteDisplay.js';
import type { VotedCardProps } from '../types/votedCard.js';
import {
  billPath,
  memberBillPath,
  memberVotePath,
  stubsCover,
  voteCardPath,
  votePath,
  voteShareUrl,
} from './voteLinks.js';

/** What both contexts need to describe one cast. */
type CastInput = {
  voteId: string;
  /** The bill the vote is listed under: a vote id no longer names it. */
  billId: string;
  bioguideId: string;
  voteCast: string;
  recordType?: string;
  voteTitle: string;
  billTitle: string;
  nameTitle: string;
  party: string;
  stateName: string;
  chamber: 'sen' | 'rep';
  state: string;
  district?: number;
  /** When the vote was held (ISO date or date-time): the chamber's vote's startTime. */
  voteDate?: string;
  /** The bill as its label reads ("H.R. 2616"): Legislation's legislationIdentifier. */
  billIdentifier?: string;
  shareOrigin: string;
  /** What stubs the build wrote — `SHARE_STUB_SCOPE` from `src/shareConfig.ts`. */
  shareStubScope?: string;
  base?: string;
};

/** Inputs needed to fill one member-context card. */
export type MemberVoteCardInput = CastInput & {
  prevVoteId?: string | null;
  nextVoteId?: string | null;
};

/** Inputs needed to fill one roll-context card. */
export type RollVoteCardInput = CastInput & {
  prevBioguideId?: string | null;
  nextBioguideId?: string | null;
  /** Public path of the member's portrait, or null when none is held. */
  imageUrl: string | null;
};

/** The member on the card face. Written only where it changes per card. */
export type VoteCardIdentity = {
  bioguideId: string;
  displayName: string;
  memberSubtitle: string;
  party: string;
  imageUrl: string | null;
  /** schema.org jobTitle: the office ("U.S. Senator"). */
  jobTitle: string;
  /** schema.org workLocation: the seat ("AL-4", "VT"). */
  seat: string;
};

/**
 * The card's microdata about the vote and the bill, which changes whenever
 * the card is refilled for another vote. Absent values remove their element:
 * the card never carries an empty or a previous vote's value.
 */
export type VoteCardMicrodata = {
  /** itemid of the chamber's VoteAction: the vote page's full URL. */
  voteItemId: string;
  /** "House" or "Senate": the chamber's vote's agent. */
  chamberName: string;
  voteDate?: string;
  /** itemid of the Legislation: the bill page's full URL. */
  billItemId: string;
  /** Legislation url, under the deployment base. */
  billUrl: string;
  billIdentifier?: string;
};

/** Values written into the dialog shell and {@link VotedCard} slots. */
export type MemberVoteCardFields = {
  voteId: string;
  voteVerb: string;
  emoji: string;
  actionLabel: string;
  voteTitle: string;
  billTitle: string;
  schemaActionOption: string;
  schemaDescription: string;
  shareUrl: string;
  prevHref: string | null;
  nextHref: string | null;
  closeHref: string;
  identity?: VoteCardIdentity;
  microdata?: VoteCardMicrodata;
};

/** The parts of the card that do not depend on where it is open. */
function castFields(input: CastInput) {
  const display = buildLegislatorVoteDisplay({
    voteCast: input.voteCast,
    nameTitle: input.nameTitle,
    party: input.party,
    stateName: input.stateName,
    chamber: input.chamber,
    state: input.state,
    district: input.district,
    recordType: input.recordType,
  });
  return {
    display,
    fields: {
      voteId: input.voteId,
      voteVerb: display.voteVerb,
      emoji: display.emoji,
      actionLabel: display.actionLabel,
      voteTitle: input.voteTitle,
      billTitle: input.billTitle,
      schemaActionOption: display.proc ? 'Yea' : display.actionLabel,
      schemaDescription: display.proc ? display.actionLabel : input.voteTitle,
      shareUrl: voteShareUrl(input.voteId, input.bioguideId, {
        origin: input.shareOrigin,
        stubs: stubsCover(input.shareStubScope ?? '', input.billId),
        base: input.base ?? '/',
      }),
      microdata: voteMicrodata({
        origin: input.shareOrigin,
        base: input.base ?? '/',
        voteId: input.voteId,
        billId: input.billId,
        chamber: input.chamber,
        voteDate: input.voteDate,
        billIdentifier: input.billIdentifier,
      }),
    },
  };
}

/** The vote's and bill's microdata for one card. */
function voteMicrodata(input: {
  origin: string;
  base: string;
  voteId: string;
  billId: string;
  chamber: 'sen' | 'rep';
  voteDate?: string;
  billIdentifier?: string;
}): VoteCardMicrodata {
  const origin = input.origin.replace(/\/$/, '');
  return {
    voteItemId: input.voteId ? origin + votePath(input.voteId, '/') : '',
    chamberName: input.chamber === 'sen' ? 'Senate' : 'House',
    voteDate: input.voteDate,
    billItemId: input.billId ? origin + billPath(input.billId, '/') : '',
    billUrl: input.billId ? billPath(input.billId, input.base) : '',
    billIdentifier: input.billIdentifier,
  };
}

/** The member's office and seat, as the card's Person names them. */
function personMicrodata(chamber: 'sen' | 'rep', state: string, district?: number) {
  return { jobTitle: memberOffice(chamber), seat: memberSeat(state, chamber === 'rep' ? district : undefined) };
}

/**
 * Derive dialog and card fields for one member×vote, opened on the member's page.
 *
 * @param input - Vote, member identity, and adjacent vote ids
 * @returns Strings and hrefs for {@link applyVoteCard}
 */
export function memberVoteCardFields(input: MemberVoteCardInput): MemberVoteCardFields {
  const base = input.base ?? '/';
  return {
    ...castFields(input).fields,
    prevHref: input.prevVoteId ? memberVotePath(input.bioguideId, input.billId, input.prevVoteId, base) : null,
    nextHref: input.nextVoteId ? memberVotePath(input.bioguideId, input.billId, input.nextVoteId, base) : null,
    closeHref: memberBillPath(input.bioguideId, input.billId, base),
  };
}

/**
 * Derive dialog and card fields for one member×vote, opened on the vote's roll.
 * Prev and next step through the roll's members; close returns to the roll.
 *
 * @param input - Vote, member identity, and adjacent member ids
 * @returns Strings, hrefs and the member identity for {@link applyVoteCard}
 */
export function rollVoteCardFields(input: RollVoteCardInput): MemberVoteCardFields {
  const base = input.base ?? '/';
  const { display, fields } = castFields(input);
  return {
    ...fields,
    prevHref: input.prevBioguideId ? voteCardPath(input.voteId, input.prevBioguideId, base) : null,
    nextHref: input.nextBioguideId ? voteCardPath(input.voteId, input.nextBioguideId, base) : null,
    closeHref: votePath(input.voteId, base),
    identity: {
      bioguideId: input.bioguideId,
      displayName: display.displayName,
      memberSubtitle: display.memberSubtitle,
      party: input.party,
      imageUrl: input.imageUrl,
      ...personMicrodata(input.chamber, input.state, input.district),
    },
  };
}

/**
 * Card fields straight from finished {@link VotedCardProps} — the share-card
 * capture page, where the server has already resolved every string and the
 * card stands alone: no dialog, so nothing to step to, close or share.
 *
 * @param props - One cast's card props, as `toVotedCardProps` builds them
 * @returns Fields for {@link applyVoteCard}
 */
export function cardFieldsFromProps(props: VotedCardProps, origin = ''): MemberVoteCardFields {
  return {
    voteId: props.voteId ?? '',
    voteVerb: props.voteVerb,
    emoji: props.emoji,
    actionLabel: props.actionLabel,
    voteTitle: props.voteTitle,
    billTitle: props.billTitle,
    schemaActionOption: props.schemaActionOption ?? props.actionLabel,
    schemaDescription: props.schemaDescription ?? props.voteTitle,
    shareUrl: '',
    prevHref: null,
    nextHref: null,
    closeHref: '',
    identity: {
      bioguideId: props.bioguideId ?? '',
      displayName: props.displayName,
      memberSubtitle: props.memberSubtitle,
      party: props.party,
      imageUrl: props.imageUrl || null,
      ...personMicrodata(props.chamber, props.state, props.district),
    },
    microdata: voteMicrodata({
      origin,
      base: '/',
      voteId: props.voteId ?? '',
      billId: props.billId ?? '',
      chamber: props.chamber,
      voteDate: props.voteDate,
      billIdentifier: props.legislationIdentifier || undefined,
    }),
  };
}

/**
 * Write {@link MemberVoteCardFields} into a dialog that already has the card markup.
 *
 * @param root - `vfu-vote-card` or an ancestor that contains it
 * @param fields - Output of {@link memberVoteCardFields} or {@link rollVoteCardFields}
 */
export function applyVoteCard(root: ParentNode, fields: MemberVoteCardFields): void {
  setText(root, '[data-field="vote-verb"]', fields.voteVerb);
  setText(root, '[data-field="action-label"]', fields.actionLabel);
  setText(root, '[data-field="vote-title"]', fields.voteTitle);
  const bill = root.querySelector<HTMLElement>('[data-field="bill-title"]');
  if (bill) {
    bill.textContent = fields.billTitle;
    bill.style.setProperty('--title-chars', String(fields.billTitle.length));
  }
  const emoji = root.querySelector<HTMLElement>('[data-field="emoji"]');
  if (emoji) {
    emoji.textContent = fields.emoji;
    emoji.hidden = !fields.emoji;
  }
  setMeta(root, '[data-field="action-option"]', fields.schemaActionOption);
  setMeta(root, '[data-field="description"]', fields.schemaDescription);
  if (fields.identity) applyIdentity(root, fields.identity);
  if (fields.microdata) applyMicrodata(root, fields.microdata, fields);

  const share = root.querySelector<HTMLInputElement>('[data-share]');
  if (share) share.value = fields.shareUrl;

  const host = root instanceof Element && root.matches('vfu-vote-card')
    ? root
    : root.querySelector('vfu-vote-card');
  host?.setAttribute('share-url', fields.shareUrl);
  host?.setAttribute('close-href', fields.closeHref);
  host?.setAttribute('vote-id', fields.voteId);
  if (fields.identity) host?.setAttribute('bioguide-id', fields.identity.bioguideId);

  setNavHref(root, '[data-prev]', fields.prevHref);
  setNavHref(root, '[data-next]', fields.nextHref);
}

/** The name the member page has always imported this under. */
export const applyMemberVoteCard = applyVoteCard;

/**
 * Write the member onto the card face: name, subtitle, portrait and the
 * schema.org Person fields that name them.
 *
 * @param root - Search root
 * @param identity - The member this card is about
 */
function applyIdentity(root: ParentNode, identity: VoteCardIdentity): void {
  setText(root, '[data-field="display-name"]', identity.displayName);
  setText(root, '[data-field="subtitle"]', identity.memberSubtitle);
  setText(root, '[data-field="party"]', identity.party);
  setMeta(root, '[data-field="identifier"]', identity.bioguideId);
  setMeta(root, '[data-field="job-title"]', identity.jobTitle);
  setMeta(root, '[data-field="seat"]', identity.seat);
  root.querySelector('[data-field="same-as"]')
    ?.setAttribute('href', `https://bioguide.congress.gov/search/bio/${identity.bioguideId}`);

  const image = root.querySelector<HTMLImageElement>('[data-field="image"]');
  const blank = root.querySelector<HTMLElement>('[data-field="image-fallback"]');
  if (image) {
    if (identity.imageUrl) {
      // Clear first: the previous member's portrait must not show while this one loads.
      image.removeAttribute('src');
      image.src = identity.imageUrl;
      image.alt = `Photo of ${identity.displayName}`;
    }
    image.hidden = !identity.imageUrl;
  }
  if (blank) blank.hidden = Boolean(identity.imageUrl);
}

/**
 * Set text content when the slot exists.
 *
 * @param root - Search root
 * @param selector - Slot selector
 * @param value - Text to write
 */
function setText(root: ParentNode, selector: string, value: string): void {
  const el = root.querySelector(selector);
  if (el) el.textContent = value;
}

/**
 * Set a meta `content` attribute when the node exists.
 *
 * @param root - Search root
 * @param selector - Meta selector
 * @param value - Content value
 */
function setMeta(root: ParentNode, selector: string, value: string): void {
  const el = root.querySelector(selector);
  if (el) el.setAttribute('content', value);
}

/**
 * Write the vote's and the bill's microdata, so a refilled card describes the
 * vote it now shows. Each optional value adds or removes its element.
 *
 * @param root - Search root
 * @param md - The vote and bill
 * @param fields - The card's other fields (the vote id, the bill's title)
 */
function applyMicrodata(root: ParentNode, md: VoteCardMicrodata, fields: MemberVoteCardFields): void {
  const vote = root.querySelector<HTMLElement>('[data-field="vote"]');
  const bill = root.querySelector<HTMLElement>('[data-field="bill"]');
  if (vote) {
    setItemId(vote, md.voteItemId);
    setValue(vote, 'vote-id', 'meta', 'identifier', fields.voteId);
    setMeta(vote, '[data-field="chamber"]', md.chamberName);
    setValue(vote, 'vote-date', 'meta', 'startTime', md.voteDate);
  }
  if (bill) {
    setItemId(bill, md.billItemId);
    setMeta(bill, '[data-field="bill-name"]', fields.billTitle);
    setValue(bill, 'bill-identifier', 'meta', 'legislationIdentifier', md.billIdentifier);
    setValue(bill, 'bill-url', 'link', 'url', md.billUrl);
  }
}

/** Set an item's itemid, or drop it when there is none. */
function setItemId(el: HTMLElement, id: string): void {
  if (id) el.setAttribute('itemid', id);
  else el.removeAttribute('itemid');
}

/**
 * Give an item one property element holding `value`, created when missing and
 * removed when there is no value: microdata never carries an empty value.
 *
 * @param scope - The item element
 * @param field - Its `data-field`
 * @param tag - `meta` (content) or `link` (href)
 * @param itemprop - The property name
 * @param value - The value, or nothing
 */
function setValue(scope: HTMLElement, field: string, tag: 'meta' | 'link', itemprop: string, value: string | undefined): void {
  let el = scope.querySelector<HTMLElement>(`:scope > [data-field="${field}"]`);
  if (!value) {
    el?.remove();
    return;
  }
  if (!el) {
    el = document.createElement(tag);
    el.setAttribute('itemprop', itemprop);
    el.dataset.field = field;
    scope.prepend(el);
  }
  el.setAttribute(tag === 'link' ? 'href' : 'content', value);
}

/**
 * Show or hide a prev/next control.
 *
 * @param root - Search root
 * @param selector - Anchor selector
 * @param href - Destination, or null to hide
 */
function setNavHref(root: ParentNode, selector: string, href: string | null): void {
  const el = root.querySelector<HTMLAnchorElement>(selector);
  if (!el) return;
  if (href) {
    el.href = href;
    el.hidden = false;
  } else {
    el.removeAttribute('href');
    el.hidden = true;
  }
}
