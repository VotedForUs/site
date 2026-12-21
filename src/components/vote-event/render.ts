/**
 * One vote as HTML: the single copy of the markup every view of a vote reads.
 *
 * The vote is a schema.org Event; each member's vote is a schema.org
 * VoteAction whose `object` is that Event (see `microdata.ts`). Members are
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
import { ELI, SCHEMA } from './microdata.js';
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

/** The member's seat: "Representative, AL-4", "Representative, VT at large", "Senator, VT". */
function seatTitle(row: VoteListRow, e: PanelEntry): string {
  const seat = e.d ? `${e.s}-${e.d}` : e.d === 0 ? `${e.s} at large` : e.s;
  return `${row.c === 'senate' ? 'Senator' : 'Representative'}, ${seat}`;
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
  return `<li itemscope itemtype="${SCHEMA.voteAction}" itemref="${ref}" data-p="${esc(e.p)}" data-s="${esc(e.s)}" data-cast="${esc(e.cast)}">` +
    `<span itemprop="agent" itemscope itemtype="${SCHEMA.person}" itemref="${partyRef(id, e.p)}">` +
      `<meta itemprop="identifier" content="${esc(e.b)}">` +
      `<meta itemprop="name" content="${esc(e.full)}">` +
      `<meta itemprop="jobTitle" content="${esc(seatTitle(model.row, e))}">` +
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
  const ids = { name: `${id}-name`, tally: `${id}-tally`, ref: `${id}-ref` };
  const when = row.t ?? row.d;
  const time = timeLabel(row.t);
  const result = resultLabel(row.s);
  const voteUrl = origin + votePath(row.i, '/');
  const billUrl = origin + billPath(row.b, '/');

  const head = `<header class="ve-head" itemscope itemtype="${SCHEMA.event}" itemid="${esc(voteUrl)}" itemref="${ids.tally}">` +
    `<link itemprop="additionalType" href="${ELI.vote}">` +
    `<meta itemprop="identifier" content="${esc(row.i)}">` +
    `<p class="ve-meta">` +
      `<span itemprop="organizer" itemscope itemtype="${SCHEMA.governmentOrganization}"><span itemprop="name">${esc(chamberLabel(row.c))}</span></span>` +
      ` · <time itemprop="startDate" datetime="${esc(when)}">${esc(dayLabel(row.d))}${time ? `, ${esc(time)}` : ''}</time>` +
      (row.r ? ` · Roll ${row.r}` : row.k ? ` · ${esc(KIND_NAMES[row.k])}` : '') +
    `</p>` +
    `<h3 class="ve-question" id="${ids.name}" itemprop="name">${esc(row.q)}</h3>` +
    (result ? `<p class="ve-result" data-result="${esc((row.s ?? '').toLowerCase())}">${esc(result)}</p>` : '') +
    `<p class="ve-about" itemprop="about" itemscope itemtype="${SCHEMA.legislation}" itemid="${esc(billUrl)}">` +
      `<a itemprop="url" href="${esc(billPath(row.b, base))}"><span itemprop="legislationIdentifier">${esc(bill?.t ?? row.b)}</span></a>` +
      (bill?.h ? ` <span itemprop="name">${esc(bill.h)}</span>` : '') +
    `</p>` +
    (model.voteLink === false ? '' : `<p class="ve-links"><a itemprop="url" href="${esc(votePath(row.i, base))}">Full vote page</a></p>`) +
  `</header>`;

  // Outside the Event, named by every VoteAction's itemref: each member's
  // vote is on this vote (`object`, by its itemid), at this time.
  const shared = `<div hidden id="${ids.ref}"><link itemprop="object" href="${esc(voteUrl)}"><meta itemprop="startTime" content="${esc(when)}"></div>`;

  const counts = tally(row, entries);
  const tallyHtml = `<dl class="ve-tally" id="${ids.tally}">` + counts.map(({ cast, n }) => {
    const prop = cast === 'Yea' ? ELI.favor : cast === 'Nay' ? ELI.against : '';
    const value = prop ? `<data itemprop="${prop}" value="${n}">${n}</data>` : `${n}`;
    return `<div data-cast="${esc(cast)}"${n ? '' : ' data-empty'}><dt>${esc(CAST_LABEL[cast] ?? cast)}</dt><dd>${value}</dd></div>`;
  }).join('') + `</dl>`;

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
    // Both filters need script (see vfu-vote-event.ts), so CSS shows them only once it runs.
    `<label class="ve-filter">State <select name="${id}-state">` +
      `<option value="">All states</option>` +
      groups.map((g) => `<option value="${esc(g.state)}">${esc(g.name)}</option>`).join('') +
    `</select></label>` +
    `<label class="ve-filter"><input type="checkbox" name="${id}-mine"> Only my members</label>` +
  `</div>`;

  const roll = `<div class="ve-roll">` +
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
