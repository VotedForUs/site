/**
 * `<vfu-votes-list>` — behaviour for the markup `VotesList.astro` rendered.
 *
 * - A row's link opens the vote in place instead (modifier-clicks still
 *   navigate). One row is open at a time, and the address carries
 *   `?vote=<id>` so an open vote can be sent to someone.
 * - "Show more" adds the next seven voting days: their rows and, in the same
 *   breath, their member positions, so every shown row opens instantly.
 * - Search and the toggles cover every vote. They need the full index and the
 *   finder's bill rows, fetched once on first use.
 * - A member's name in an open vote opens their vote card over the list
 *   (modifier-clicks still go to the member's page), with previous and next
 *   stepping through the members in the order the panel shows them. The
 *   address gains `&member=<bioguide>`, so the card reopens on reload and the
 *   back button closes it. The full vote page and bill page links still leave.
 *
 * What it reads:
 *
 *   inline   members.json, week 0's rows and positions — the first screen opens
 *            rows with no request
 *   fetched  /votes/index.json, /finder/bills.json — once, for "show more", search
 *            and a deep link to an older vote
 *            /votes/weeks/{n}.json — with week n's rows, or when a search hit
 *            from an unshown week is opened
 */
import type { BillRow } from '../../utils/finderMatch/index.js';
import { castsForVote, type VoteListRow, type VoteMember, type VoteWeek } from '../../utils/votesList.js';
import {
  filterVotes, groupByDay, hasFilters, panelEntries, parseMyMembers, searchVotes,
  type MyMembers, type PanelEntry, type VoteFilters,
} from '../../utils/votesListView.js';
import { PANEL_LAYOUTS, renderDayHeading, renderPanel, renderVoteRow, type PanelLayout } from './render.js';
import { applyVoteCard } from '../../utils/memberVoteCard.js';
import { listVoteCardFields } from '../../utils/votesListCard.js';

const MINE_KEY = 'vfu:my-members';
const LAYOUT_KEY = 'vfu:panel-layout';

/** Storage that may throw (private mode, blocked) — never let it break the list. */
const storage = {
  get(key: string): string | null {
    try { return window.localStorage.getItem(key); } catch { return null; }
  },
  set(key: string, value: string): void {
    try { window.localStorage.setItem(key, value); } catch { /* not kept; fine */ }
  },
};

async function fetchJson<T>(url: string): Promise<T> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: ${response.status}`);
  return response.json() as Promise<T>;
}

function readInline<T>(root: HTMLElement, name: string): T | null {
  const el = root.querySelector(`script[data-votes-json="${name}"]`);
  if (!el?.textContent) return null;
  try { return JSON.parse(el.textContent) as T; } catch { return null; }
}

export class VfuVotesList extends HTMLElement {
  #members: Record<string, VoteMember> = {};
  #firstRows: VoteListRow[] = [];
  #weeks = new Map<number, Promise<VoteWeek>>();
  #rows: Promise<VoteListRow[]> | null = null;
  #bills: Promise<BillRow[]> | null = null;
  #billsById: Map<string, BillRow> | null = null;
  #shownWeeks = 1;
  #query = '';
  #filters: VoteFilters = {};
  #openId: string | null = null;
  #stateChip: string | undefined;
  #mine: MyMembers = { members: [] };
  #layout: PanelLayout = 'cast';
  #browse: HTMLElement | null = null;
  #results: HTMLElement | null = null;
  #status: HTMLElement | null = null;
  #more: HTMLButtonElement | null = null;
  #input: HTMLInputElement | null = null;
  #statusDefault = '';
  #searchTimer: ReturnType<typeof setTimeout> | undefined;
  /** The open vote's members, as its panel last listed them. */
  #entries: PanelEntry[] = [];
  #card: HTMLElement | null = null;
  /** Whose card is open over the list, if anyone's. */
  #cardMember: string | null = null;
  /** True while this element closes the dialog itself, so close is not a dismissal. */
  #silentCardClose = false;

  get base(): string { return this.getAttribute('base') || '/'; }
  get votesBase(): string { return this.getAttribute('votes-base') || '/votes/'; }
  get finderBase(): string { return this.getAttribute('finder-base') || '/finder/'; }
  get weekCount(): number { return Number(this.getAttribute('week-count')) || 0; }
  get shareOrigin(): string { return this.getAttribute('share-origin') || window.location.origin; }
  get shareStubScope(): string { return this.getAttribute('share-stub-scope') ?? ''; }

  connectedCallback() {
    this.#browse = this.querySelector('[data-votes-browse]');
    this.#results = this.querySelector('[data-votes-results]');
    this.#status = this.querySelector('[data-votes-status]');
    this.#more = this.querySelector('[data-votes-more]');
    this.#input = this.querySelector('input[name="q"]');
    if (!this.#browse || !this.#results) return;
    this.#statusDefault = this.#status?.textContent ?? '';

    this.#members = readInline<Record<string, VoteMember>>(this, 'members') ?? {};
    this.#firstRows = readInline<VoteListRow[]>(this, 'rows-0') ?? [];
    const week0 = readInline<VoteWeek>(this, 'week-0');
    if (week0) this.#weeks.set(0, Promise.resolve(week0));
    this.#mine = parseMyMembers(storage.get(MINE_KEY));

    const params = new URLSearchParams(window.location.search);
    const asked = params.get('panel') ?? storage.get(LAYOUT_KEY);
    if (asked && (PANEL_LAYOUTS as readonly string[]).includes(asked)) this.#layout = asked as PanelLayout;

    this.#enhanceRows(this);
    this.addEventListener('click', this.#onClick);
    this.addEventListener('keydown', this.#onKeydown);
    this.querySelector('form')?.addEventListener('submit', this.#onSubmit);
    this.#input?.addEventListener('input', this.#onInput);
    this.#more?.addEventListener('click', () => void this.#showMore());
    this.#card = this.querySelector('vfu-vote-card');
    this.#card?.addEventListener('vfu-vote-close', this.#onCardClose);
    this.#card?.addEventListener('vfu-vote-step', this.#onCardStep);
    window.addEventListener('popstate', this.#onPopState);

    const q = params.get('q');
    if (q && this.#input) {
      this.#input.value = q;
      this.#query = q;
    }
    const vote = params.get('vote');
    const member = params.get('member');
    void (async () => {
      if (this.#query) await this.#applySearch(false);
      if (vote) await this.#openFromLink(vote);
      // A shared or reloaded card: open it over the vote it names.
      if (vote && member && this.#openId === vote) await this.#showCard(member, { push: false });
    })();
  }

  disconnectedCallback() {
    this.removeEventListener('click', this.#onClick);
    this.removeEventListener('keydown', this.#onKeydown);
    this.#card?.removeEventListener('vfu-vote-close', this.#onCardClose);
    this.#card?.removeEventListener('vfu-vote-step', this.#onCardStep);
    window.removeEventListener('popstate', this.#onPopState);
  }

  // ── Data ───────────────────────────────────────────────────────────────

  #allRows(): Promise<VoteListRow[]> {
    this.#rows ??= fetchJson<VoteListRow[]>(`${this.votesBase}index.json`).catch((err) => {
      this.#rows = null;
      throw err;
    });
    return this.#rows;
  }

  async #billMap(): Promise<Map<string, BillRow>> {
    if (this.#billsById) return this.#billsById;
    this.#bills ??= fetchJson<BillRow[]>(`${this.finderBase}bills.json`).catch((err) => {
      this.#bills = null;
      throw err;
    });
    this.#billsById = new Map((await this.#bills).map((b) => [b.i, b]));
    return this.#billsById;
  }

  #week(w: number): Promise<VoteWeek> {
    let week = this.#weeks.get(w);
    if (!week) {
      week = fetchJson<VoteWeek>(`${this.votesBase}weeks/${w}.json`);
      week.catch(() => this.#weeks.delete(w));
      this.#weeks.set(w, week);
    }
    return week;
  }

  async #rowById(id: string): Promise<VoteListRow | undefined> {
    return (await this.#allRows()).find((row) => row.i === id);
  }

  // ── Rendering ──────────────────────────────────────────────────────────

  #rowsHtml(rows: VoteListRow[], bills: Map<string, BillRow>): string {
    return groupByDay(rows)
      .map((day) => `<section class="vote-day-group">${renderDayHeading(day.day, day.rows.length)}` +
        day.rows.map((row) => renderVoteRow(row, bills.get(row.b), this.base)).join('') + `</section>`)
      .join('');
  }

  /** Make each row's link behave as the toggle it is. */
  #enhanceRows(root: ParentNode) {
    for (const link of root.querySelectorAll<HTMLAnchorElement>('[data-vote-toggle]:not([role])')) {
      link.setAttribute('role', 'button');
      link.setAttribute('aria-expanded', 'false');
    }
  }

  #setStatus(text: string) {
    if (this.#status) this.#status.textContent = text;
  }

  async #showMore() {
    if (!this.#more) return;
    const w = this.#shownWeeks;
    this.#more.disabled = true;
    try {
      // Rows and positions together: a shown row always opens instantly.
      const [rows, bills] = await Promise.all([this.#allRows(), this.#billMap(), this.#week(w)]);
      const html = this.#rowsHtml(rows.filter((row) => row.w === w), bills);
      this.#browse?.insertAdjacentHTML('beforeend', html);
      if (this.#browse) this.#enhanceRows(this.#browse);
      this.#shownWeeks = w + 1;
      this.#more.hidden = this.#shownWeeks >= this.weekCount;
    } catch {
      this.#setStatus('The next days did not load. Try again in a moment.');
    } finally {
      this.#more.disabled = false;
    }
  }

  /** Searching or filtering: every matching vote, from the whole index. */
  async #applySearch(writeUrl = true) {
    const active = Boolean(this.#query.trim()) || hasFilters(this.#filters);
    if (writeUrl) this.#writeUrl();
    if (!active) {
      this.#results!.hidden = true;
      this.#results!.innerHTML = '';
      this.#browse!.hidden = false;
      if (this.#more) this.#more.hidden = this.#shownWeeks >= this.weekCount;
      this.#setStatus(this.#statusDefault);
      return;
    }
    this.#setStatus('Searching every vote…');
    try {
      const [rows, billMap] = await Promise.all([this.#allRows(), this.#billMap()]);
      const bills = [...billMap.values()];
      const matched = filterVotes(searchVotes(rows, bills, this.#query), this.#filters);
      this.#results!.innerHTML = matched.length
        ? this.#rowsHtml(matched, billMap)
        : `<div class="finder-empty"><h3>No votes match.</h3><p>Try a bill number like “HR 1”, a nickname, “roll 245”, or a date like “May 13”.</p></div>`;
      this.#enhanceRows(this.#results!);
      this.#results!.hidden = false;
      this.#browse!.hidden = true;
      if (this.#more) this.#more.hidden = true;
      this.#setStatus(`${matched.length} of ${rows.length} votes`);
      // Whatever was open is still open if it is still listed.
      if (this.#openId && !this.#results!.querySelector(`[data-vote-row="${CSS.escape(this.#openId)}"]`)) this.#openId = null;
      if (this.#openId) void this.#open(this.#openId, false);
    } catch {
      this.#setStatus('Search is unavailable right now — the list of votes did not load.');
    }
  }

  /** The visible copy of a row: in the results while searching, else the list. */
  #rowEl(id: string): HTMLElement | null {
    const scope = this.#results && !this.#results.hidden ? this.#results : this.#browse;
    return scope?.querySelector<HTMLElement>(`[data-vote-row="${CSS.escape(id)}"]`) ?? null;
  }

  async #renderPanel(id: string) {
    const rowEl = this.#rowEl(id);
    const panel = rowEl?.querySelector<HTMLElement>('[data-vote-panel]');
    if (!rowEl || !panel) return;
    const row = await this.#rowFor(id);
    if (!row) return;
    let entries: ReturnType<typeof panelEntries> = [];
    // Every vote has a member list: a roll call's casts, or on a voice or
    // consent vote each member seated that day (a Yea by consent)
    if (!this.#weeks.has(row.w)) panel.innerHTML = `<p class="panel-hint">Loading…</p>`;
    try {
      entries = panelEntries(castsForVote(await this.#week(row.w), row), this.#members);
    } catch {
      panel.innerHTML = `<p class="panel-hint">This vote’s members did not load. <a href="${rowEl.querySelector('a')?.getAttribute('href') ?? '#'}">Open the vote’s page</a>.</p>`;
      return;
    }
    if (this.#openId !== id) return; // closed while loading
    this.#entries = entries;
    panel.innerHTML = renderPanel({ row, entries, mine: this.#mine, state: this.#stateChip, layout: this.#layout, base: this.base });
  }

  /** A row as data: week 0's rows are inline; anything else is in the full index. */
  async #rowFor(id: string): Promise<VoteListRow | undefined> {
    return this.#firstRows.find((row) => row.i === id) ?? this.#rowById(id);
  }

  // ── Open / close ───────────────────────────────────────────────────────

  async #open(id: string, writeUrl = true) {
    if (this.#openId && this.#openId !== id) this.#close(false);
    const rowEl = this.#rowEl(id);
    if (!rowEl) return;
    this.#openId = id;
    this.#stateChip = undefined;
    rowEl.setAttribute('data-open', '');
    rowEl.querySelector('[data-vote-toggle]')?.setAttribute('aria-expanded', 'true');
    const panel = rowEl.querySelector<HTMLElement>('[data-vote-panel]');
    if (panel) panel.hidden = false;
    if (writeUrl) this.#writeUrl();
    await this.#renderPanel(id);
  }

  #close(writeUrl = true) {
    if (!this.#openId) return;
    this.#hideCard();
    this.#cardMember = null;
    this.#entries = [];
    for (const rowEl of this.querySelectorAll<HTMLElement>(`[data-vote-row="${CSS.escape(this.#openId)}"]`)) {
      rowEl.removeAttribute('data-open');
      rowEl.querySelector('[data-vote-toggle]')?.setAttribute('aria-expanded', 'false');
      const panel = rowEl.querySelector<HTMLElement>('[data-vote-panel]');
      if (panel) { panel.hidden = true; panel.innerHTML = ''; }
    }
    this.#openId = null;
    if (writeUrl) this.#writeUrl();
  }

  /** `?vote=` naming a vote past the first week: show the weeks up to it, then open it. */
  async #openFromLink(id: string) {
    if (!this.#rowEl(id)) {
      try {
        const row = await this.#rowById(id);
        if (!row) return;
        if (this.#results && !this.#results.hidden) {
          // A search is on and the vote is not in it: leave the search alone.
          return;
        }
        while (this.#shownWeeks <= row.w) await this.#showMore();
      } catch {
        return;
      }
    }
    await this.#open(id, false);
    this.#rowEl(id)?.scrollIntoView({ block: 'start' });
  }

  #writeUrl() {
    const href = this.#listHref(this.#cardMember);
    if (href !== this.#currentHref()) window.history.replaceState(null, '', href);
  }

  /** This page's address with the open vote, the search, and a member's card or none. */
  #listHref(member: string | null): string {
    const url = new URL(window.location.href);
    if (this.#openId) url.searchParams.set('vote', this.#openId); else url.searchParams.delete('vote');
    if (this.#query.trim()) url.searchParams.set('q', this.#query.trim()); else url.searchParams.delete('q');
    if (this.#openId && member) url.searchParams.set('member', member); else url.searchParams.delete('member');
    return url.pathname + url.search + url.hash;
  }

  #currentHref(): string {
    return window.location.pathname + window.location.search + window.location.hash;
  }

  #pushUrl(href: string) {
    if (href !== this.#currentHref()) window.history.pushState(null, '', href);
  }

  // ── Member card ────────────────────────────────────────────────────────

  /**
   * The open panel's members in the order it shows them, each once — the
   * order previous and next step through. "Your members" is a shortcut to
   * names listed again below it, so it is not counted.
   */
  #shownOrder(): string[] {
    const panel = this.#openId ? this.#rowEl(this.#openId)?.querySelector('[data-vote-panel]') : null;
    const seen = new Set<string>();
    for (const chip of panel?.querySelectorAll<HTMLElement>('.member-chip[data-member]') ?? []) {
      if (chip.closest('[data-mine]')) continue;
      seen.add(chip.dataset.member as string);
    }
    return [...seen];
  }

  /**
   * Fill the dialog with one member's cast on the open vote and show it.
   *
   * @param bioguideId - The member
   * @param options.push - Whether to push the `&member=` address
   */
  async #showCard(bioguideId: string, { push }: { push: boolean }) {
    const id = this.#openId;
    if (!this.#card || !id) return;
    const entry = this.#entries.find((e) => e.b === bioguideId);
    const row = await this.#rowFor(id);
    if (!entry || !row) return; // not on this vote
    let billTitle = row.b;
    let billIdentifier: string | undefined;
    try {
      const bill = (await this.#billMap()).get(row.b);
      billTitle = bill?.h ?? row.b;
      billIdentifier = bill?.t;
    } catch { /* the id will do */ }
    if (this.#openId !== id) return; // the vote closed meanwhile

    const order = this.#shownOrder();
    const at = order.indexOf(bioguideId);
    applyVoteCard(this.#card, listVoteCardFields({
      row,
      entry,
      billTitle,
      billIdentifier,
      prev: at > 0 ? order[at - 1] : null,
      next: at >= 0 && at < order.length - 1 ? order[at + 1] : null,
      hrefFor: (member) => this.#listHref(member),
      shareOrigin: this.shareOrigin,
      shareStubScope: this.shareStubScope,
      base: this.base,
    }));
    this.#cardMember = bioguideId;
    const dialog = this.#card.querySelector('dialog');
    if (dialog && !dialog.open) dialog.showModal();
    if (push) this.#pushUrl(this.#listHref(bioguideId));
  }

  /** Close the dialog without treating it as the reader dismissing it. */
  #hideCard() {
    const dialog = this.#card?.querySelector('dialog');
    if (!dialog?.open) return;
    this.#silentCardClose = true;
    dialog.close();
    this.#silentCardClose = false;
  }

  /** The reader dismissed the card: the address goes back to the open vote. */
  #onCardClose = () => {
    if (this.#silentCardClose) return;
    this.#cardMember = null;
    this.#pushUrl(this.#listHref(null));
  };

  #onCardStep = (event: Event) => {
    const href = (event as CustomEvent<{ href?: string }>).detail?.href;
    const member = href ? new URL(href, window.location.href).searchParams.get('member') : null;
    if (member) void this.#showCard(member, { push: true });
  };

  /** Back and forward move between cards, and close the card at the vote. */
  #onPopState = () => {
    const params = new URLSearchParams(window.location.search);
    const member = params.get('member');
    if (member && params.get('vote') === this.#openId) {
      void this.#showCard(member, { push: false });
    } else {
      this.#hideCard();
      this.#cardMember = null;
    }
  };

  // ── Events ─────────────────────────────────────────────────────────────

  #onClick = (event: MouseEvent) => {
    const target = event.target as HTMLElement;

    const toggle = target.closest<HTMLAnchorElement>('[data-vote-toggle]');
    if (toggle) {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
      event.preventDefault();
      const id = toggle.closest<HTMLElement>('[data-vote-row]')?.dataset.voteRow;
      if (!id) return;
      if (this.#openId === id) this.#close(); else void this.#open(id);
      return;
    }

    const filter = target.closest<HTMLButtonElement>('[data-filter]');
    if (filter) {
      const kind = filter.dataset.filter as keyof VoteFilters;
      const on = filter.getAttribute('aria-pressed') !== 'true';
      for (const sibling of this.querySelectorAll<HTMLButtonElement>(`[data-filter="${kind}"]`)) {
        sibling.setAttribute('aria-pressed', String(on && sibling === filter));
      }
      if (kind === 'final') this.#filters.final = on || undefined;
      else if (kind === 'chamber') this.#filters.chamber = on ? (filter.value as VoteFilters['chamber']) : undefined;
      else this.#filters.result = on ? (filter.value as VoteFilters['result']) : undefined;
      void this.#applySearch();
      return;
    }

    if (!this.#openId) return;
    // A member's name opens their card here; a modifier-click still goes to their page.
    const memberLink = target.closest<HTMLAnchorElement>('.member-chip[data-member] a[href]');
    if (memberLink && this.#card) {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
      event.preventDefault();
      const b = memberLink.closest<HTMLElement>('.member-chip')?.dataset.member;
      if (b) void this.#showCard(b, { push: true });
      return;
    }
    const stateChip = target.closest<HTMLButtonElement>('[data-state-chip]');
    if (stateChip) {
      this.#stateChip = stateChip.dataset.stateChip || undefined;
      void this.#renderPanel(this.#openId);
      return;
    }
    const save = target.closest<HTMLButtonElement>('[data-save-state]');
    if (save) {
      const state = save.dataset.saveState || undefined;
      this.#mine = state ? { ...this.#mine, state } : { members: this.#mine.members };
      storage.set(MINE_KEY, JSON.stringify(this.#mine));
      void this.#renderPanel(this.#openId);
      return;
    }
    const pin = target.closest<HTMLButtonElement>('[data-pin]');
    if (pin) {
      const b = pin.dataset.pin as string;
      const members = this.#mine.members.includes(b)
        ? this.#mine.members.filter((m) => m !== b)
        : [...this.#mine.members, b];
      this.#mine = { ...this.#mine, members };
      storage.set(MINE_KEY, JSON.stringify(this.#mine));
      void this.#renderPanel(this.#openId);
      return;
    }
    const layout = target.closest<HTMLButtonElement>('[data-layout]');
    if (layout) {
      this.#layout = layout.dataset.layout as PanelLayout;
      storage.set(LAYOUT_KEY, this.#layout);
      void this.#renderPanel(this.#openId);
      return;
    }
    const seat = target.closest<HTMLButtonElement>('.seat');
    if (seat) {
      const panel = seat.closest('[data-vote-panel]');
      for (const other of panel?.querySelectorAll('.seat[aria-pressed="true"]') ?? []) other.setAttribute('aria-pressed', 'false');
      seat.setAttribute('aria-pressed', 'true');
      const readout = panel?.querySelector('[data-seat-readout]');
      if (readout) readout.textContent = seat.dataset.seatLabel ?? '';
    }
  };

  /** A link that acts as a button answers Space too. */
  #onKeydown = (event: KeyboardEvent) => {
    if (event.key !== ' ') return;
    const toggle = (event.target as HTMLElement).closest('[data-vote-toggle]');
    if (!toggle) return;
    event.preventDefault();
    (toggle as HTMLElement).click();
  };

  #onSubmit = (event: Event) => {
    event.preventDefault();
    clearTimeout(this.#searchTimer);
    this.#query = this.#input?.value ?? '';
    void this.#applySearch();
  };

  #onInput = () => {
    clearTimeout(this.#searchTimer);
    this.#searchTimer = setTimeout(() => {
      this.#query = this.#input?.value ?? '';
      void this.#applySearch();
    }, 180);
  };
}

if (typeof customElements !== 'undefined' && !customElements.get('vfu-votes-list')) {
  customElements.define('vfu-votes-list', VfuVotesList);
}
