/**
 * HTML for the votes list: a row, and the panel a row opens into, in each of
 * the four treatments under review.
 *
 * Plain functions returning markup, because the same row is rendered twice —
 * at build time for the first week (the Astro components wrap these with
 * `set:html`) and in the browser for every week after it and every search —
 * and two copies of a row would drift. Every value is escaped here.
 */
import { billPath, memberVotePath, votePath } from '../../utils/voteLinks.js';
import type { BillRow } from '../../utils/finderMatch/index.js';
import type { VoteListRow } from '../../utils/votesList.js';
import {
  byCast, byParty, byState, chamberLabel, dayLabel, finalLabel, isMine, partySplitLabel, partyState,
  resultLabel, statesOn, tallyLabel, timeLabel, type MyMembers, type PanelEntry,
} from '../../utils/votesListView.js';

/** The four ways the panel can lay out a roll, while one is chosen. */
export const PANEL_LAYOUTS = ['cast', 'party', 'state', 'seats'] as const;
export type PanelLayout = (typeof PANEL_LAYOUTS)[number];

export const PANEL_LAYOUT_LABELS: Record<PanelLayout, string> = {
  cast: 'By vote',
  party: 'By party',
  state: 'By state',
  seats: 'Seats',
};

const ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

/** Escape text for HTML content and attribute values. */
export function esc(value: unknown): string {
  return String(value ?? '').replace(/[&<>"']/g, ch => ESCAPES[ch]);
}

const KIND_LABELS = { voice: 'Voice vote', 'unanimous-consent': 'Unanimous consent' } as const;

const PARTY_PLURALS: Record<string, string> = { R: 'Republicans', D: 'Democrats', I: 'Independents', L: 'Libertarians' };

/** "Republicans", or the letter for a party with no name here. */
export function partyHeading(party: string): string {
  return PARTY_PLURALS[party] ?? (party || 'Party unknown');
}

/** Short cast letters for the badges. */
const CAST_SHORT: Record<string, string> = { Yea: 'Y', Nay: 'N', Present: 'P', 'Not Voting': 'NV' };

/** One day's heading. */
export function renderDayHeading(day: string, count: number): string {
  return `<h3 class="vote-day" data-day="${esc(day)}"><span>${esc(dayLabel(day))}</span>` +
    `<span class="vote-day-count">${count} ${count === 1 ? 'vote' : 'votes'}</span></h3>`;
}

/**
 * One vote row: a link to the vote's own page that the list turns into a
 * toggle, and the empty panel it opens into.
 *
 * @param row - The vote
 * @param bill - Its bill's finder row, when the index has it
 * @param base - Deployment base
 */
export function renderVoteRow(row: VoteListRow, bill: BillRow | undefined, base = '/'): string {
  const href = votePath(row.i, base);
  const result = resultLabel(row.s);
  const final = finalLabel(row);
  const time = timeLabel(row.t);
  const panelId = `panel-${row.i}`;

  const side: string[] = [];
  if (row.y) {
    side.push(`<span class="vote-tally">${esc(tallyLabel(row.y))}</span>`);
    if (row.p) side.push(`<span class="vote-split">${esc(partySplitLabel(row.p))}</span>`);
  } else if (row.k) {
    side.push(`<span class="vote-kind">${esc(KIND_LABELS[row.k])}</span>`);
  }

  return `<article class="vote-row" data-vote-row="${esc(row.i)}" data-week="${row.w}"${row.f ? ' data-final' : ''}>` +
    `<a class="vote-toggle" href="${esc(href)}" data-vote-toggle aria-controls="${esc(panelId)}">` +
      `<span class="vote-lead">` +
        `<span class="vote-chamber" data-chamber="${row.c}">${esc(chamberLabel(row.c))}</span>` +
        (time ? `<span class="vote-time">${esc(time)}</span>` : '') +
      `</span>` +
      // The bill leads: a reader scans for what was voted on, then how.
      `<span class="vote-main">` +
        `<span class="vote-bill">` +
          `<span class="row-id">${esc(bill?.t ?? row.b)}</span> ` +
          `<span class="vote-bill-title">${esc(bill?.h ?? '')}</span>` +
        `</span>` +
        `<span class="vote-question">${esc(row.q)}` +
          (result ? ` <span class="vote-result" data-result="${esc((row.s ?? '').toLowerCase())}">${esc(result)}</span>` : '') +
        `</span>` +
        (final ? `<span class="final-tag">${esc(final)}</span>` : '') +
      `</span>` +
      `<span class="vote-side">${side.join('')}${row.r ? `<span class="vote-roll">Roll ${row.r}</span>` : ''}</span>` +
    `</a>` +
    `<div class="vote-panel" id="${esc(panelId)}" data-vote-panel hidden></div>` +
  `</article>`;
}

/** Everything a panel needs. */
export type PanelModel = {
  row: VoteListRow;
  entries: PanelEntry[];
  mine: MyMembers;
  /** The state chip that is on, if any: the roll shows that delegation only. */
  state?: string;
  layout: PanelLayout;
  base?: string;
};

function memberChip(e: PanelEntry, model: PanelModel, showCast: boolean): string {
  const pinned = model.mine.members.includes(e.b);
  const href = memberVotePath(e.b, model.row.b, model.row.i, model.base ?? '/');
  return `<span class="member-chip" data-member="${esc(e.b)}" data-s="${esc(e.s)}" data-cast="${esc(e.cast)}">` +
    `<button type="button" class="member-pin" data-pin="${esc(e.b)}" aria-pressed="${pinned}" ` +
      `aria-label="${pinned ? 'Unpin' : 'Pin'} ${esc(e.full)}">${pinned ? '★' : '☆'}</button>` +
    `<a href="${esc(href)}" title="${esc(e.full)}">${esc(e.last)} <span class="member-ps">${esc(partyState(e))}</span></a>` +
    (showCast ? `<span class="cast-badge" data-cast="${esc(e.cast)}" title="${esc(castTitle(e.cast, model))}">${esc(CAST_SHORT[e.cast] ?? e.cast)}</span>` : '') +
  `</span>`;
}

/** A cast as its badge's title reads: on a vote with no roll call, with the kind of vote named. */
function castTitle(cast: string, model: PanelModel): string {
  if (!model.row.k) return cast;
  return `${cast} by ${model.row.k === 'voice' ? 'voice vote' : 'unanimous consent'}`;
}

function chipList(entries: PanelEntry[], model: PanelModel, showCast: boolean): string {
  return `<div class="member-chips">${entries.map(e => memberChip(e, model, showCast)).join('')}</div>`;
}

/** Yea · Nay · Present · Not voting, each a column of names, by party then surname. */
export function renderByCast(model: PanelModel): string {
  return `<div class="panel-cast">` + byCast(model.entries).map(group =>
    `<section class="cast-col" data-group data-cast="${esc(group.cast)}">` +
      `<h4><span class="cast-badge" data-cast="${esc(group.cast)}" title="${esc(castTitle(group.cast, model))}">${esc(group.cast)}</span> <span class="count">${group.entries.length}</span></h4>` +
      chipList(group.entries, model, false) +
    `</section>`).join('') + `</div>`;
}

/** Each party, in the fixed D, R, I order, with its members by cast. */
export function renderByParty(model: PanelModel): string {
  return `<div class="panel-party">` + byParty(model.entries).map(group =>
    `<section class="party-lane" data-group data-party="${esc(group.party)}">` +
      `<h4>${esc(partyHeading(group.party))} <span class="count">${group.casts.map(c => `${esc(c.cast)} ${c.entries.length}`).join(' · ')}</span></h4>` +
      group.casts.map(c =>
        `<div class="lane-cast" data-group><p class="lane-label" title="${esc(castTitle(c.cast, model))}">${esc(c.cast)}</p>${chipList(c.entries, model, false)}</div>`,
      ).join('') +
    `</section>`).join('') + `</div>`;
}

/** States A–Z, each delegation with its casts. */
export function renderByState(model: PanelModel): string {
  return `<div class="panel-state">` + byState(model.entries).map(group =>
    `<section class="state-row" data-group data-state="${esc(group.state)}">` +
      `<h4>${esc(group.state || '—')}</h4>` +
      chipList(group.entries, model, true) +
    `</section>`).join('') + `</div>`;
}

/**
 * A seat per member, grouped by party (D, R, I) and coloured by cast. A seat is a
 * button; choosing one names the member in the readout below.
 */
export function renderSeats(model: PanelModel): string {
  const parties = byParty(model.entries);
  return `<div class="panel-seats">` + parties.map(group =>
    `<section class="seat-party" data-group data-party="${esc(group.party)}">` +
      `<h4>${esc(partyHeading(group.party))} <span class="count">${group.casts.map(c => `${esc(c.cast)} ${c.entries.length}`).join(' · ')}</span></h4>` +
      `<div class="seat-grid">` + group.casts.flatMap(c => c.entries).map(e =>
        `<button type="button" class="seat" data-member="${esc(e.b)}" data-s="${esc(e.s)}" data-cast="${esc(e.cast)}" ` +
          `data-seat-label="${esc(`${e.last} ${partyState(e)} — ${e.cast}`)}" aria-label="${esc(`${e.full}, ${partyState(e)}: ${e.cast}`)}"` +
          `></button>`,
      ).join('') + `</div>` +
    `</section>`).join('') +
    `<p class="seat-readout" data-seat-readout aria-live="polite">Choose a seat to see who it is.</p>` +
  `</div>`;
}

const RENDERERS: Record<PanelLayout, (model: PanelModel) => string> = {
  cast: renderByCast,
  party: renderByParty,
  state: renderByState,
  seats: renderSeats,
};

/** The reader's members on this vote, first, with their casts. */
function renderMine(model: PanelModel): string {
  const mine = model.entries.filter(e => isMine(e, model.mine));
  const label = model.mine.state ? `Your members · ${esc(model.mine.state)}` : 'Your members';
  if (!mine.length) {
    const hint = model.mine.state || model.mine.members.length
      ? 'None of your members were on this vote.'
      : 'Pin a member with ☆, or pick a state and save it, to see them here first on every vote.';
    return `<section class="panel-mine" data-mine><h4>${label}</h4><p class="panel-hint">${hint}</p></section>`;
  }
  return `<section class="panel-mine" data-mine><h4>${label}</h4>${chipList(mine, model, true)}</section>`;
}

/**
 * The open panel: links, state chips, the reader's own members, then the roll
 * in the chosen layout. A vote with no roll says so and stops there.
 */
export function renderPanel(model: PanelModel): string {
  const base = model.base ?? '/';
  const links = `<p class="panel-links">` +
    `<a href="${esc(votePath(model.row.i, base))}">Full vote page</a>` +
    `<a href="${esc(billPath(model.row.b, base))}">Bill page</a>` +
  `</p>`;

  const what = model.row.k === 'voice' ? 'a voice vote' : model.row.k ? 'unanimous consent' : 'this vote';
  const result = resultLabel(model.row.s);
  if (!model.entries.length) {
    return `<div class="panel-inner">${links}<p class="panel-hint">${result ? `${esc(result)} by ${what}. ` : ''}` +
      `No member-by-member record is kept for ${what}.</p></div>`;
  }
  // A Yea on a vote with no roll call is only defensible with the kind of vote
  // named beside it (see VoteTable.astro), so the panel says so above the list.
  const who = model.row.c === 'senate' ? 'senator' : 'member';
  const consentNote = model.row.k
    ? `<p class="panel-hint panel-consent">${result ? `${esc(result)} by ${what}. ` : ''}` +
      `No member-by-member record is kept for ${what}, but any ${who} could have demanded a recorded vote and none did, ` +
      `so each ${who} seated that day is listed as a Yea by ${model.row.k === 'voice' ? 'voice vote' : 'unanimous consent'}.</p>`
    : '';

  const states = statesOn(model.entries);
  const stateChips = `<div class="panel-states" role="group" aria-label="Show one state">` +
    `<button type="button" class="finder-chip" data-state-chip="" aria-pressed="${!model.state}">All</button>` +
    states.map(s => `<button type="button" class="finder-chip" data-state-chip="${esc(s)}" aria-pressed="${model.state === s}">${esc(s)}</button>`).join('') +
  `</div>`;
  const saveState = model.state && model.state !== model.mine.state
    ? `<button type="button" class="panel-save" data-save-state="${esc(model.state)}">Save ${esc(model.state)} as my state</button>`
    : model.mine.state && model.state === model.mine.state
      ? `<button type="button" class="panel-save" data-save-state="">Forget my state (${esc(model.mine.state)})</button>`
      : '';
  const layouts = `<div class="panel-layouts" role="group" aria-label="Panel layout">` +
    PANEL_LAYOUTS.map(l => `<button type="button" class="finder-chip" data-layout="${l}" aria-pressed="${model.layout === l}">${esc(PANEL_LAYOUT_LABELS[l])}</button>`).join('') +
  `</div>`;

  return `<div class="panel-inner" data-layout-current="${model.layout}">` +
    `<div class="panel-head">${links}${layouts}</div>` +
    consentNote +
    stateChips + saveState +
    renderMine(model) +
    // The state chip narrows the roll, never the reader's own members.
    `<div class="panel-body">${RENDERERS[model.layout](
      model.state ? { ...model, entries: model.entries.filter(e => e.s === model.state) } : model,
    )}</div>` +
  `</div>`;
}
