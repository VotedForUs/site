/**
 * `<vfu-vote-event>` — what script adds to one vote's HTML (`render.ts`).
 *
 * CSS already draws every view. This element only does what CSS cannot, or
 * cannot cheaply:
 *
 * - **Order.** Moves the members into the chosen view's order, so reading and
 *   Tab order follow the columns on screen. The elements are moved, never
 *   rebuilt: their microdata, and focus inside them, stay as they are.
 * - **Filters.** One state, or only the reader's members, by `hidden`. CSS
 *   could do the state filter alone, but only with a rule per state, and those
 *   56 rules were two thirds of the page's style time.
 * - **Memory.** Remembers the view; marks the reader's members (pinned, or
 *   from their saved state) with `data-mine`.
 * - **Announcing.** One status message per change, never one per member.
 *
 * Sort keys are read from the markup itself — the bioguide id and surname
 * from the member's microdata and link, party, state and cast from the three
 * `data-*` hooks — so the HTML carries nothing for script alone.
 */
import {
  VOTE_EVENT_VIEWS, VOTE_EVENT_VIEW_LABELS, compareForView, groupOf, type MemberKey, type VoteEventView,
} from './model.js';
import { isMine, parseMyMembers } from '../../utils/votesListView.js';
import { partyHeading } from '../votes/render.js';

const VIEW_KEY = 'vfu:vote-event-view';
const MINE_KEY = 'vfu:my-members';

const storage = {
  get(key: string): string | null {
    try { return window.localStorage.getItem(key); } catch { return null; }
  },
  set(key: string, value: string): void {
    try { window.localStorage.setItem(key, value); } catch { /* not kept; fine */ }
  },
};

type Member = { el: HTMLElement; key: MemberKey; home: HTMLElement; state: HTMLElement };

function readMember(el: HTMLElement): Member {
  const { p = '', s = '', cast = '' } = el.dataset;
  const b = el.querySelector('meta[itemprop="identifier"]')?.getAttribute('content') ?? '';
  const last = el.querySelector('a')?.firstChild?.textContent?.trim() ?? '';
  const home = el.parentElement as HTMLElement;
  return { el, key: { b, last, p, s, cast }, home, state: home.closest('li') as HTMLElement };
}

/** Move without losing state where the browser can (`moveBefore`), else append. */
function moveTo(list: HTMLElement, node: HTMLElement) {
  const parent = list as HTMLElement & { moveBefore?: (n: Node, ref: Node | null) => void };
  if (typeof parent.moveBefore === 'function' && node.isConnected) parent.moveBefore(node, null);
  else list.append(node);
}

export class VfuVoteEvent extends HTMLElement {
  /** In the HTML's order, which is the by-state view's order. */
  #members: Member[] = [];
  #states: HTMLElement | null = null;
  #flat: HTMLElement | null = null;
  #status: HTMLElement | null = null;
  #select: HTMLSelectElement | null = null;
  #onlyMine: HTMLInputElement | null = null;
  #view: VoteEventView = 'state';

  connectedCallback() {
    this.#states = this.querySelector('.ve-states');
    this.#flat = this.querySelector('.ve-flat');
    this.#status = this.querySelector('[data-ve-status]');
    this.#select = this.querySelector('.ve-filter select');
    this.#onlyMine = this.querySelector('.ve-filter input[type="checkbox"]');
    if (!this.#states || !this.#flat) return;
    this.#members = [...this.#states.querySelectorAll<HTMLElement>('.ve-members > li')].map(readMember);

    const mine = parseMyMembers(storage.get(MINE_KEY));
    for (const m of this.#members) m.el.toggleAttribute('data-mine', isMine(m.key, mine));

    // A radio the reader changed before this script ran wins; then the view
    // they last chose; then the one the HTML was written with.
    const radios = [...this.querySelectorAll<HTMLInputElement>('.ve-views input')];
    const picked = radios.find((r) => r.checked && !r.defaultChecked)?.value;
    const saved = storage.get(VIEW_KEY);
    const remembered = saved && (VOTE_EVENT_VIEWS as readonly string[]).includes(saved) ? saved : undefined;
    const start = (picked ?? remembered ?? radios.find((r) => r.checked)?.value ?? 'state') as VoteEventView;
    const radio = radios.find((r) => r.value === start);
    if (radio) radio.checked = true;
    this.#apply(start, false);
    this.#filter(false);

    this.addEventListener('change', this.#onChange);
  }

  disconnectedCallback() {
    this.removeEventListener('change', this.#onChange);
  }

  /** The view now shown. */
  get view(): VoteEventView { return this.#view; }

  /** Put the members in a view's order. Grouped-by-state is the HTML's own order. */
  #apply(view: VoteEventView, announce = true) {
    const states = this.#states!;
    const flat = this.#flat!;
    this.#view = view;
    for (const m of this.#members) m.el.removeAttribute('data-group-start');
    if (view === 'state') {
      for (const m of this.#members) moveTo(m.home, m.el);
      states.hidden = false;
      flat.hidden = true;
    } else {
      const compare = compareForView(view);
      let group = '';
      for (const m of [...this.#members].sort((a, b) => compare(a.key, b.key))) {
        const g = groupOf(view, m.key);
        if (g !== group) {
          m.el.setAttribute('data-group-start', view === 'cast' ? g : partyHeading(g));
          group = g;
        }
        moveTo(flat, m.el);
      }
      flat.hidden = false;
      states.hidden = true;
    }
    if (announce) {
      storage.set(VIEW_KEY, view);
      this.#say();
    }
  }

  /** Hide every member outside the chosen state, or not the reader's; and any state left empty. */
  #filter(announce = true) {
    const state = this.#select?.value ?? '';
    const onlyMine = Boolean(this.#onlyMine?.checked);
    const shown = new Set<HTMLElement>();
    for (const m of this.#members) {
      const show = (!state || m.key.s === state) && (!onlyMine || m.el.hasAttribute('data-mine'));
      m.el.hidden = !show;
      if (show) shown.add(m.state);
    }
    for (const li of this.#states!.children as HTMLCollectionOf<HTMLElement>) li.hidden = !shown.has(li);
    if (announce) this.#say();
  }

  /** One message for the change just made: what is shown, and how many. */
  #say() {
    if (!this.#status) return;
    const shown = this.#members.filter((m) => !m.el.hidden).length;
    const where = this.#select?.value ? `, ${this.#select.selectedOptions[0]?.textContent}` : '';
    const whose = this.#onlyMine?.checked ? ', my members only' : '';
    this.#status.textContent = `${VOTE_EVENT_VIEW_LABELS[this.#view]}${where}${whose}: ${shown} of ${this.#members.length} members`;
  }

  #onChange = (event: Event) => {
    const target = event.target as HTMLElement;
    if (target instanceof HTMLInputElement && target.type === 'radio' && target.closest('.ve-views')) {
      if (target.checked) this.#apply(target.value as VoteEventView);
      return;
    }
    if (target.closest('.ve-filter')) this.#filter();
  };
}

if (typeof customElements !== 'undefined' && !customElements.get('vfu-vote-event')) {
  customElements.define('vfu-vote-event', VfuVoteEvent);
}
