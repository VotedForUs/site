/**
 * One vote as HTML: the single copy of the markup every view of a vote reads.
 *
 * The vote is the chamber's schema.org VoteAction; its outcome, its counts and
 * the list of members' votes are its `result`s (see `microdata.ts`). Members are
 * written grouped by state. The other views — by vote, by party — are the
 * same elements, laid out by CSS (`vote-event.css`) and put in that view's
 * order by `vfu-vote-event`. Nothing here renders a view.
 *
 * A member is the heaviest part of the page (a House vote has 435), so each
 * carries only what the microdata needs and three short `data-*` hooks for the
 * CSS: party, state and cast. No classes, no ids, no per-view attributes, and
 * nothing every member shares — the vote, its time and each party are
 * written once and named with `itemref`.
 *
 * A plain function returning markup, like `votes/render.ts`, so the same
 * string can come from the build or from the browser. Every value is escaped.
 */
import { esc, partyHeading } from '../votes/render.js';
import { billPath, voteCardPath, votePath } from '../../utils/voteLinks.js';
import type { BillRow } from '../../utils/finderMatch/index.js';
import type { VoteListRow } from '../../utils/votesList.js';
import { chamberLabel, dayLabel, partyState, resultLabel, timeLabel, type PanelEntry } from '../../utils/votesListView.js';
import { partyName } from '../../utils/partyName.js';
import { SCHEMA } from './microdata.js';
import { VOTE_EVENT_VIEWS, VOTE_EVENT_VIEW_LABELS, parties, stateGroups, tally, type VoteEventView } from './model.js';

export type VoteEventModel = {
  row: VoteListRow;
  entries: PanelEntry[];
  /** The bill's finder row, for its label and title. */
  bill?: BillRow;
  /** Deployment base for links. */
  base?: string;
  /** Site origin, for the items' global ids. */
  origin?: string;
  /** The view the radios start on. The HTML order is always by state. */
  view?: VoteEventView;
  /** Show the "Full vote page" link — off on the vote page itself. */
  voteLink?: boolean;
};

const KIND_NAMES = { voice: 'voice vote', 'unanimous-consent': 'unanimous consent' } as const;

/** Cast labels as the tally reads them. */
const CAST_LABEL: Record<string, string> = { 'Not Voting': 'Not voting' };

/** The seat a member holds: "AL-4", "VT at large", or a senator's "VT". */
function seat(e: PanelEntry): string {
  return e.d ? `${e.s}-${e.d}` : e.d === 0 ? `${e.s} at large` : e.s;
}

/** The id of a party's shared Organization item on this vote. */
const partyRef = (id: string, party: string) => `${id}-party-${party.replace(/[^A-Za-z]/g, '') || 'none'}`;

/**
 * One member's vote. Their name is the one link, so the one Tab stop: it opens
 * their card on this vote. Anything every member would repeat is written once
 * and named by `itemref`: the vote itself (`object`) and its time on the
 * VoteAction, and the party (`affiliation`) on the Person.
 */
function renderMember(model: VoteEventModel, id: string, ref: string, e: PanelEntry): string {
  // District 0 is an at-large seat: the state alone names it.
  const ps = e.d ? `${partyState(e)}-${e.d}` : partyState(e);
  const kind = model.row.k ? KIND_NAMES[model.row.k] : '';
  return `<li itemprop="itemListElement" itemscope itemtype="${SCHEMA.voteAction}" itemref="${ref}" data-p="${esc(e.p)}" data-s="${esc(e.s)}" data-cast="${esc(e.cast)}">` +
    `<span itemprop="agent" itemscope itemtype="${SCHEMA.person}" itemref="${partyRef(id, e.p)} ${id}-job">` +
      `<meta itemprop="identifier" content="${esc(e.b)}">` +
      `<meta itemprop="name" content="${esc(e.full)}">` +
      `<span hidden itemprop="workLocation" itemscope itemtype="${SCHEMA.administrativeArea}"><meta itemprop="name" content="${esc(seat(e))}"></span>` +
      `<a href="${esc(voteCardPath(model.row.i, e.b, model.base ?? '/'))}">${esc(e.last)} <span>${esc(ps)}</span></a>` +
    `</span> ` +
    `<data itemprop="actionOption" value="${esc(e.cast)}">${esc(CAST_LABEL[e.cast] ?? e.cast)}</data>` +
    // A Yea with no roll call is only defensible with the kind of vote named beside it.
    (kind ? `<meta itemprop="description" content="${esc(`${e.cast} by ${kind}`)}">` : '') +
  `</li>`;
}

/** The consent note: why a vote with no roll call lists members as Yea. */
function consentNote(row: VoteListRow): string {
  if (!row.k) return '';
  const what = KIND_NAMES[row.k];
  const who = row.c === 'senate' ? 'senator' : 'member';
  const result = resultLabel(row.s);
  return `<p class="ve-note">${result ? `${esc(result)} by ${what}. ` : ''}No member-by-member record is kept for ${what}, ` +
    `but any ${who} could have demanded a recorded vote and none did, so each ${who} seated that day is listed as a Yea by ${what}.</p>`;
}

/**
 * The vote, with every member's vote in it.
 *
 * @param model - The vote, its members and the bill
 */
export function renderVoteEvent(model: VoteEventModel): string {
  const { row, entries, bill } = model;
  const base = model.base ?? '/';
  const origin = model.origin ?? '';
  const view = model.view ?? 'state';
  const id = `ve-${row.i.replace(/[^a-z0-9-]/gi, '-')}`;
  const ids = { name: `${id}-name`, tally: `${id}-tally`, roll: `${id}-roll`, ref: `${id}-ref` };
  const when = row.t ?? row.d;
  const time = timeLabel(row.t);
  const result = resultLabel(row.s);
  const voteUrl = origin + votePath(row.i, '/');
  const billUrl = origin + billPath(row.b, '/');

  const head = `<header class="ve-head" itemscope itemtype="${SCHEMA.voteAction}" itemid="${esc(voteUrl)}"` +
      ` itemref="${entries.length ? `${ids.tally} ${ids.roll}` : ids.tally}">` +
    `<meta itemprop="identifier" content="${esc(row.i)}">` +
    `<link itemprop="actionStatus" href="${SCHEMA.completed}">` +
    `<p class="ve-meta">` +
      `<span itemprop="agent" itemscope itemtype="${SCHEMA.governmentOrganization}"><span itemprop="name">${esc(chamberLabel(row.c))}</span></span>` +
      ` · <time itemprop="startTime" datetime="${esc(when)}">${esc(dayLabel(row.d))}${time ? `, ${esc(time)}` : ''}</time>` +
      (row.r ? ` · Roll ${row.r}` : row.k ? ` · ${esc(KIND_NAMES[row.k])}` : '') +
    `</p>` +
    `<h3 class="ve-question" id="${ids.name}" itemprop="name">${esc(row.q)}</h3>` +
    (result ? `<p class="ve-result" data-result="${esc((row.s ?? '').toLowerCase())}" itemprop="result" itemscope itemtype="${SCHEMA.thing}">` +
      `<span itemprop="name">${esc(result)}</span></p>` : '') +
    `<p class="ve-about" itemprop="object" itemscope itemtype="${SCHEMA.legislation}" itemid="${esc(billUrl)}">` +
      `<a itemprop="url" href="${esc(billPath(row.b, base))}"><span itemprop="legislationIdentifier">${esc(bill?.t ?? row.b)}</span></a>` +
      (bill?.h ? ` <span itemprop="name">${esc(bill.h)}</span>` : '') +
    `</p>` +
    (model.voteLink === false ? '' : `<p class="ve-links"><a itemprop="url" href="${esc(votePath(row.i, base))}">Full vote page</a></p>`) +
  `</header>`;

  // Outside the vote, named by every member's itemref: each member's vote is
  // on this vote (`object`, by its itemid), at this time, and every member
  // holds the same office.
  const shared = `<div hidden id="${ids.ref}"><link itemprop="object" href="${esc(voteUrl)}"><meta itemprop="startTime" content="${esc(when)}"></div>` +
    `<meta hidden id="${id}-job" itemprop="jobTitle" content="${row.c === 'senate' ? 'U.S. Senator' : 'U.S. Representative'}">`;

  // Each count is one of the vote's results: a PropertyValue, with the cast as
  // its propertyID so code need not match the label.
  const counts = tally(row, entries);
  const tallyHtml = `<dl class="ve-tally" id="${ids.tally}">` + counts.map(({ cast, n }) =>
    `<div data-cast="${esc(cast)}"${n ? '' : ' data-empty'} itemprop="result" itemscope itemtype="${SCHEMA.propertyValue}">` +
      `<dt itemprop="name">${esc(CAST_LABEL[cast] ?? cast)}</dt>` +
      `<dd><data itemprop="value" value="${n}">${n}</data><meta itemprop="propertyID" content="${esc(cast)}"></dd>` +
    `</div>`).join('') + `</dl>`;

  if (!entries.length) {
    const what = row.k ? KIND_NAMES[row.k] : 'this vote';
    return `<article class="vote-event" id="${id}" aria-labelledby="${ids.name}">` +
      head + (row.y ? tallyHtml : `<dl class="ve-tally" id="${ids.tally}"></dl>`) +
      `<p class="ve-note">${result ? `${esc(result)} by ${what}. ` : ''}No member-by-member record is kept for ${what}.</p>` +
    `</article>`;
  }

  const partyList = parties(entries);
  // One Organization per party, outside every item; each Person names theirs with itemref.
  const affiliations = `<div hidden>` + partyList.map(({ party }) =>
    `<span id="${partyRef(id, party)}" itemprop="affiliation" itemscope itemtype="${SCHEMA.organization}"><meta itemprop="name" content="${esc(partyName(party))}"></span>`,
  ).join('') + `</div>`;
  const partyHtml = `<dl class="ve-parties">` + partyList.map(({ party, n }) =>
    `<div data-p="${esc(party)}"><dt>${esc(partyHeading(party))}</dt><dd>${n}</dd></div>`,
  ).join('') + `</dl>`;

  const groups = stateGroups(entries);
  const controls = `<div class="ve-controls">` +
    `<fieldset class="ve-views"><legend>Show members</legend>` +
      VOTE_EVENT_VIEWS.map((v) =>
        `<label><input type="radio" name="${id}-view" value="${v}"${v === view ? ' checked' : ''}> ${esc(VOTE_EVENT_VIEW_LABELS[v])}</label>`,
      ).join('') +
    `</fieldset>` +
  `</div>`;

  // The members' votes are the vote's last result: one list, in either of its
  // two <ol>s, wherever the element has moved them.
  const roll = `<div class="ve-roll" id="${ids.roll}" itemprop="result" itemscope itemtype="${SCHEMA.itemList}">` +
    `<meta itemprop="numberOfItems" content="${entries.length}">` +
    `<ol class="ve-list ve-states">` + groups.map((g) =>
      `<li data-s="${esc(g.state)}">` +
        `<h4>${esc(g.name)} <span>${g.counts.map((c) => `${esc(CAST_LABEL[c.cast] ?? c.cast)} ${c.n}`).join(' · ')}</span></h4>` +
        `<ol class="ve-members">${g.members.map((e) => renderMember(model, id, ids.ref, e)).join('')}</ol>` +
      `</li>`).join('') +
    `</ol>` +
    // Where the element puts the members for any other view, in that view's order.
    `<ol class="ve-list ve-flat" hidden></ol>` +
  `</div>`;

  return `<article class="vote-event" id="${id}" aria-labelledby="${ids.name}">` +
    head + shared + affiliations + consentNote(row) + tallyHtml + partyHtml + controls +
    `<p class="visually-hidden" role="status" data-ve-status></p>` +
    roll +
  `</article>`;
}
