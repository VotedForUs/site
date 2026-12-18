/**
 * `<vfu-vote-event>` — what script adds to one vote's HTML (`render.ts`).
 *
 * CSS already draws every view. This element only does what CSS cannot:
 *
 * - **Order.** Moves the member elements into the chosen view's order, so
 *   reading and Tab order follow the columns on screen. The elements are moved,
 *   never rebuilt: the microdata, and focus inside them, stay as they are.
 * - **Memory.** Remembers the view, and marks the reader's members (pinned, or
 *   from their saved state) with `data-mine` for the CSS to show.
 * - **Announcing.** One status message per change, never one per member.
 * - **Escape.** Hides a seat's hover label (WCAG 1.4.13).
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

function keyOf(el: HTMLElement): MemberKey {
  const { b = '', last = '', p = '', s = '', cast = '', d } = el.dataset;
  return { b, last, p, s, cast, d: d == null ? undefined : Number(d) };
}

/** Move without losing state where the browser can (`moveBefore`), else append. */
function moveTo(list: HTMLElement, node: HTMLElement) {
  const parent = list as HTMLElement & { moveBefore?: (n: Node, ref: Node | null) => void };
  if (typeof parent.moveBefore === 'function' && node.isConnected) parent.moveBefore(node, null);
  else list.append(node);
}

export class VfuVoteEvent extends HTMLElement {
  #members: HTMLElement[] = [];
  /** Each member's own state list, where the "by state" view puts it back. */
  #home = new Map<HTMLElement, HTMLElement>();
  #states: HTMLElement | null = null;
  #flat: HTMLElement | null = null;
  #status: HTMLElement | null = null;
  #view: VoteEventView = 'state';

  connectedCallback() {
    this.#states = this.querySelector('.ve-states');
    this.#flat = this.querySelector('.ve-flat');
    this.#status = this.querySelector('[data-ve-status]');
    this.#members = [...this.querySelectorAll<HTMLElement>('.ve-member')];
    for (const m of this.#members) this.#home.set(m, m.parentElement as HTMLElement);
    if (!this.#states || !this.#flat) return;

    this.#markMine();
    // A radio the reader changed before this script ran wins; then the view
    // they last chose; then the one the HTML was written with.
    const radios = [...this.querySelectorAll<HTMLInputElement>('.ve-views input')];
    const picked = radios.find((r) => r.checked && !r.defaultChecked)?.value;
    const saved = storage.get(VIEW_KEY);
    const remembered = saved && (VOTE_EVENT_VIEWS as readonly string[]).includes(saved) ? saved : undefined;
    const start = (picked ?? remembered ?? this.#radio()?.value ?? 'state') as VoteEventView;
    const radio = this.querySelector<HTMLInputElement>(`.ve-views input[value="${start}"]`);
    if (radio) radio.checked = true;
    this.#apply(start, false);

    this.addEventListener('change', this.#onChange);
    this.addEventListener('keydown', this.#onKeydown);
    this.addEventListener('focusout', this.#onLeave);
    this.addEventListener('pointerout', this.#onLeave);
  }

  disconnectedCallback() {
    this.removeEventListener('change', this.#onChange);
    this.removeEventListener('keydown', this.#onKeydown);
    this.removeEventListener('focusout', this.#onLeave);
    this.removeEventListener('pointerout', this.#onLeave);
  }

  /** The view now shown. */
  get view(): VoteEventView { return this.#view; }

  #radio(): HTMLInputElement | null {
    return this.querySelector<HTMLInputElement>('.ve-views input:checked');
  }

  /** Put the members in a view's order. Grouped-by-state is the HTML's own order. */
  #apply(view: VoteEventView, announce = true) {
    const states = this.#states!;
    const flat = this.#flat!;
    this.#view = view;
    for (const m of this.#members) m.removeAttribute('data-group-start');
    if (view === 'state') {
      const compare = compareForView('state');
      for (const m of [...this.#members].sort((a, b) => compare(keyOf(a), keyOf(b)))) moveTo(this.#home.get(m)!, m);
      states.hidden = false;
      flat.hidden = true;
    } else {
      const compare = compareForView(view);
      let group = '';
      for (const m of [...this.#members].sort((a, b) => compare(keyOf(a), keyOf(b)))) {
        const g = groupOf(view, keyOf(m));
        if (g !== group) {
          m.setAttribute('data-group-start', view === 'cast' ? g : partyHeading(g));
          group = g;
        }
        moveTo(flat, m);
      }
      flat.hidden = false;
      states.hidden = true;
    }
    if (announce) {
      storage.set(VIEW_KEY, view);
      this.#say();
    }
  }

  #markMine() {
    const mine = parseMyMembers(storage.get(MINE_KEY));
    for (const m of this.#members) m.toggleAttribute('data-mine', isMine(keyOf(m), mine));
  }

  /** One message for the change just made: what is shown, and how many. */
  #say() {
    if (!this.#status) return;
    const select = this.querySelector<HTMLSelectElement>('.ve-filter select');
    const onlyMine = this.querySelector<HTMLInputElement>('.ve-mine-toggle input')?.checked;
    const shown = this.#members.filter((m) =>
      (!select?.value || m.dataset.s === select.value) && (!onlyMine || m.hasAttribute('data-mine')));
    const where = select?.value ? `, ${select.selectedOptions[0]?.textContent}` : '';
    const whose = onlyMine ? ', my members only' : '';
    this.#status.textContent = `${VOTE_EVENT_VIEW_LABELS[this.#view]}${where}${whose}: ${shown.length} of ${this.#members.length} members`;
  }

  #onChange = (event: Event) => {
    const target = event.target as HTMLInputElement | HTMLSelectElement;
    if (target.closest('.ve-views') && target instanceof HTMLInputElement && target.checked) {
      this.#apply(target.value as VoteEventView);
      return;
    }
    if (target.closest('.ve-filter, .ve-mine-toggle')) this.#say();
  };

  #onKeydown = (event: KeyboardEvent) => {
    if (event.key !== 'Escape') return;
    const member = (event.target as HTMLElement).closest<HTMLElement>('.ve-member');
    member?.setAttribute('data-dismissed', '');
    for (const hovered of this.querySelectorAll<HTMLElement>('.ve-member:hover')) hovered.setAttribute('data-dismissed', '');
  };

  #onLeave = (event: Event) => {
    const member = (event.target as HTMLElement).closest?.('.ve-member');
    member?.removeAttribute('data-dismissed');
  };
}

if (typeof customElements !== 'undefined' && !customElements.get('vfu-vote-event')) {
  customElements.define('vfu-vote-event', VfuVoteEvent);
}
