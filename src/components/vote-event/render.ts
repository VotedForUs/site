/**
 * One vote as HTML: the single copy of the markup every view of a vote reads.
 *
 * The vote is a schema.org Event; each member's vote inside it is a
 * schema.org VoteAction (see `microdata.ts` for the vocabulary). Members are
 * written grouped by state. The other views — by vote, by party, seats — are
 * the same elements, laid out by CSS (`vote-event.css`) and put in that
 * view's order by `vfu-vote-event`. Nothing here renders a view.
 *
 * A plain function returning markup, like `votes/render.ts`, so the same
 * string can come from the build or from the browser. Every value is escaped.
 */
import { esc, partyHeading } from '../votes/render.js';
import { billPath, memberPath, voteCardPath, votePath } from '../../utils/voteLinks.js';
import type { BillRow } from '../../utils/finderMatch/index.js';
import type { VoteListRow } from '../../utils/votesList.js';
import { chamberLabel, dayLabel, partyState, resultLabel, timeLabel, type PanelEntry } from '../../utils/votesListView.js';
import { partyName } from '../../utils/partyName.js';
import { ELI, SCHEMA } from './microdata.js';
import {
  VOTE_EVENT_VIEWS, VOTE_EVENT_VIEW_LABELS, parties, stateGroups, tally, type VoteEventView,
} from './model.js';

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

/** The member's seat as the card names it: "Representative, AL-4" / "Senator, VT". */
function seatTitle(row: VoteListRow, e: PanelEntry): string {
  const seat = e.d ? `${e.s}-${e.d}` : e.d === 0 ? `${e.s} at large` : e.s;
  return `${row.c === 'senate' ? 'Senator' : 'Representative'}, ${seat}`;
}

function renderMember(model: VoteEventModel, ids: Ids, cols: Cols, e: PanelEntry): string {
  const base = model.base ?? '/';
  const origin = model.origin ?? '';
  // District 0 is an at-large seat: the state alone names it.
  const ps = e.d ? `${partyState(e)}-${e.d}` : partyState(e);
  const kind = model.row.k ? KIND_NAMES[model.row.k] : '';
  return `<li class="ve-member" itemprop="${ELI.consistsOf}" itemscope itemtype="${SCHEMA.voteAction}" itemref="${ids.object} ${ids.when}"` +
      ` data-b="${esc(e.b)}" data-last="${esc(e.last)}" data-p="${esc(e.p)}" data-s="${esc(e.s)}"` +
      (e.d != null ? ` data-d="${e.d}"` : '') +
      ` data-cast="${esc(e.cast)}" data-cast-col="${cols.cast.get(e.cast) ?? 0}" data-party-col="${cols.party.get(e.p) ?? 0}">` +
    `<span class="ve-agent" itemprop="agent" itemscope itemtype="${SCHEMA.person}" itemid="${esc(origin + memberPath(e.b, '/'))}">` +
      `<meta itemprop="identifier" content="${esc(e.b)}">` +
      `<meta itemprop="name" content="${esc(e.full)}">` +
      `<meta itemprop="jobTitle" content="${esc(seatTitle(model.row, e))}">` +
      `<span hidden itemprop="affiliation" itemscope itemtype="${SCHEMA.organization}"><meta itemprop="name" content="${esc(partyName(e.p))}"></span>` +
      // The one stop per member: their name opens their card on this vote.
      `<a class="ve-name" href="${esc(voteCardPath(model.row.i, e.b, base))}" data-label="${esc(`${e.full} · ${ps} · ${CAST_LABEL[e.cast] ?? e.cast}`)}">` +
        `<span itemprop="familyName">${esc(e.last)}</span> <span class="ve-ps">${esc(ps)}</span>` +
      `</a>` +
    `</span> ` +
    `<data class="ve-cast" itemprop="actionOption" value="${esc(e.cast)}">${esc(CAST_LABEL[e.cast] ?? e.cast)}</data>` +
    (kind ? `<meta itemprop="description" content="${esc(`${e.cast} by ${kind}`)}">` : '') +
  `</li>`;
}

type Ids = { root: string; name: string; tally: string; roll: string; object: string; when: string };
type Cols = { cast: Map<string, number>; party: Map<string, number> };

/** Column numbers for the by-vote and by-party layouts: one per cast or party on this vote. */
function columns(model: VoteEventModel): Cols {
  const casts = tally(model.row, model.entries).filter((c) => c.n > 0).map((c) => c.cast);
  return {
    cast: new Map(casts.map((c, i) => [c, i + 1])),
    party: new Map(parties(model.entries).map((p, i) => [p.party, i + 1])),
  };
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
  const slug = row.i.replace(/[^a-z0-9-]/gi, '-');
  const ids: Ids = {
    root: `ve-${slug}`,
    name: `ve-${slug}-name`,
    tally: `ve-${slug}-tally`,
    roll: `ve-${slug}-roll`,
    object: `ve-${slug}-object`,
    when: `ve-${slug}-when`,
  };
  const when = row.t ?? row.d;
  const time = timeLabel(row.t);
  const result = resultLabel(row.s);
  const cols = columns(model);
  const billUrl = origin + billPath(row.b, '/');

  const head = `<header class="ve-head" itemscope itemtype="${SCHEMA.event}" itemid="${esc(origin + votePath(row.i, '/'))}"` +
      (entries.length ? ` itemref="${ids.tally} ${ids.roll}"` : ` itemref="${ids.tally}"`) + `>` +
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

  // Not inside the Event: each VoteAction names these with itemref, so the
  // bill and the time are written once, not once per member.
  const shared = `<link id="${ids.object}" itemprop="object" href="${esc(billUrl)}">` +
    `<meta id="${ids.when}" itemprop="startTime" content="${esc(when)}">`;

  const counts = tally(row, entries);
  const tallyHtml = `<dl class="ve-tally" id="${ids.tally}">` + counts.map(({ cast, n }) => {
    const prop = cast === 'Yea' ? ELI.favor : cast === 'Nay' ? ELI.against : '';
    const value = prop ? `<data itemprop="${prop}" value="${n}">${n}</data>` : `${n}`;
    return `<div data-cast="${esc(cast)}" data-cast-col="${cols.cast.get(cast) ?? 0}"${n ? '' : ' data-empty'}>` +
      `<dt>${esc(CAST_LABEL[cast] ?? cast)}</dt><dd>${value}</dd></div>`;
  }).join('') + `</dl>`;

  if (!entries.length) {
    const what = row.k ? KIND_NAMES[row.k] : 'this vote';
    return `<article class="vote-event" id="${ids.root}" aria-labelledby="${ids.name}" data-members="0">` +
      head + shared + (row.y ? tallyHtml : `<dl class="ve-tally" id="${ids.tally}"></dl>`) +
      `<p class="ve-note">${result ? `${esc(result)} by ${what}. ` : ''}No member-by-member record is kept for ${what}.</p>` +
    `</article>`;
  }

  const partyList = parties(entries);
  const partyHtml = `<dl class="ve-parties">` + partyList.map(({ party, n }) =>
    `<div data-p="${esc(party)}" data-party-col="${cols.party.get(party)}"><dt>${esc(partyHeading(party))}</dt><dd>${n}</dd></div>`,
  ).join('') + `</dl>`;

  const groups = stateGroups(entries);
  const controls = `<div class="ve-controls">` +
    `<fieldset class="ve-views"><legend>Show members</legend>` +
      VOTE_EVENT_VIEWS.map((v) =>
        `<label><input type="radio" name="${ids.root}-view" value="${v}"${v === view ? ' checked' : ''}> ${esc(VOTE_EVENT_VIEW_LABELS[v])}</label>`,
      ).join('') +
    `</fieldset>` +
    `<label class="ve-filter">State <select name="${ids.root}-state">` +
      `<option value="">All states</option>` +
      groups.map((g) => `<option value="${esc(g.state)}">${esc(g.name)}</option>`).join('') +
    `</select></label>` +
    `<label class="ve-mine-toggle"><input type="checkbox" name="${ids.root}-mine"> Only my members</label>` +
  `</div>`;

  const memberCols: Cols = cols;
  const roll = `<div class="ve-roll" id="${ids.roll}">` +
    `<ol class="ve-list ve-states">` + groups.map((g) =>
      `<li class="ve-state" data-s="${esc(g.state)}">` +
        `<h4 class="ve-state-name">${esc(g.name)} <span class="ve-count">${g.counts.map((c) => `${esc(CAST_LABEL[c.cast] ?? c.cast)} ${c.n}`).join(' · ')}</span></h4>` +
        `<ol class="ve-members">${g.members.map((e) => renderMember(model, ids, memberCols, e)).join('')}</ol>` +
      `</li>`).join('') +
    `</ol>` +
    // Where the element puts the members for any other view, in that view's order.
    `<ol class="ve-list ve-flat" hidden></ol>` +
  `</div>`;

  return `<article class="vote-event" id="${ids.root}" aria-labelledby="${ids.name}" data-members="${entries.length}"` +
      ` data-chamber="${row.c}" style="--ve-cast-cols:${cols.cast.size};--ve-party-cols:${cols.party.size}">` +
    head + shared + consentNote(row) + tallyHtml + partyHtml + controls +
    `<p class="ve-status visually-hidden" role="status" data-ve-status></p>` +
    roll +
  `</article>`;
}
