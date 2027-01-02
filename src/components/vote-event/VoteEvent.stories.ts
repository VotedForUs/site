/**
 * One vote, one copy of the HTML, three views drawn by CSS — the prototype for
 * replacing the panel components under "Votes/Panel".
 *
 * Every story checks the same contract in the browser: the microdata reads
 * back as one item, the chamber's VoteAction, whose results are the outcome,
 * the counts and a list of one VoteAction per member pointing back at it; and
 * the members sit in the order the view shows them, so Tab and a screen
 * reader follow the screen.
 */
import preview from '../../../.storybook/preview';
import { expect, waitFor, within } from 'storybook/test';
import VoteEvent from './VoteEvent.astro';
import { compareForView, type MemberKey, type VoteEventView } from './model';
import { SCHEMA, itemsOf, textOf, topLevelItems } from './microdata';
import { consentVote, fixtureBills, houseVote, savedMine, senateVote, voiceVote } from '../votes/fixtures';
import type { PanelEntry } from '../../utils/votesListView.js';

const VIEW_KEY = 'vfu:vote-event-view';
const MINE_KEY = 'vfu:my-members';

type Args = { entries: PanelEntry[]; view?: VoteEventView; state?: string; onlyMine?: boolean };

/** A fixture vote with its bill's finder row, as the list would join it. */
const withBill = <T extends { row: { b: string } }>(vote: T) => ({ ...vote, bill: fixtureBills.find((b) => b.i === vote.row.b) });

/** The element has run: its view is set. */
async function ready(root: HTMLElement) {
  await customElements.whenDefined('vfu-vote-event');
  const el = root.querySelector('vfu-vote-event') as HTMLElement & { view?: VoteEventView };
  await waitFor(() => expect(el.view).toBeDefined());
}

/** The vote's microdata, read the way a crawler would. */
async function expectMicrodata(root: HTMLElement, args: Args) {
  const items = topLevelItems(root);
  await expect(items.map((i) => i.type)).toEqual([[SCHEMA.voteAction]]);
  const [vote] = items;
  await expect(textOf(itemsOf(vote, 'agent')[0], 'name')).toMatch(/^(House|Senate)$/);
  await expect(itemsOf(vote, 'object')[0]?.type).toEqual([SCHEMA.legislation]);
  const results = itemsOf(vote, 'result');
  await expect(results.filter((r) => r.type.includes(SCHEMA.propertyValue)).map((r) => textOf(r, 'propertyID')))
    .toEqual(expect.arrayContaining(['Yea']));
  const lists = results.filter((r) => r.type.includes(SCHEMA.itemList));
  await expect(lists).toHaveLength(1);
  const votes = itemsOf(lists[0], 'itemListElement');
  await expect(votes).toHaveLength(args.entries.length);
  // One assertion per rule, not per member: a House vote has 431, and a step
  // each made the story too slow for Chromatic to render.
  const agents = votes.map((v) => itemsOf(v, 'agent')[0]);
  await expect(votes.filter((v) => v.type.join() !== SCHEMA.voteAction)).toEqual([]);
  await expect(new Set(agents.map((a) => textOf(a, 'identifier'))).size).toBe(args.entries.length);
  await expect(agents.map((a) => textOf(itemsOf(a, 'affiliation')[0], 'name'))
    .filter((name) => !/^(Democrat|Republican|Independent)/.test(name))).toEqual([]);
  await expect(agents.filter((a) => !textOf(a, 'jobTitle') || !textOf(itemsOf(a, 'workLocation')[0], 'name'))).toEqual([]);
  await expect(votes.map((v) => textOf(v, 'actionOption')).filter((o) => !/^(Yea|Nay|Present|Not Voting)$/.test(o))).toEqual([]);
  await expect(votes.filter((v) => textOf(v, 'object') !== vote.id || textOf(v, 'startTime') === '')).toEqual([]);
}

/** Members in DOM order are in the view's order, and each has one stop. */
async function expectOrder(root: HTMLElement, view: VoteEventView) {
  await ready(root);
  const el = root.querySelector('vfu-vote-event') as HTMLElement & { view: VoteEventView };
  await waitFor(() => expect(el.view).toBe(view));
  const members = [...root.querySelectorAll<HTMLElement>('li[itemscope]')].filter((m) => m.checkVisibility());
  const keys = members.map((m): MemberKey => ({
    b: m.querySelector('meta[itemprop="identifier"]')?.getAttribute('content') ?? '',
    last: m.querySelector('a')?.firstChild?.textContent?.trim() ?? '',
    p: m.dataset.p ?? '', s: m.dataset.s ?? '', cast: m.dataset.cast ?? '',
  }));
  // By state is the HTML's own order; the other views are sorted by the element.
  if (view !== 'state') await expect(keys.map((k) => k.b)).toEqual([...keys].sort(compareForView(view)).map((k) => k.b));
  const stops = members.map((m) => m.querySelectorAll('a, button, input, select, [tabindex]').length);
  await expect(stops.filter((n) => n !== 1)).toEqual([]);
}

const meta = preview.meta({
  title: 'Votes/Vote event',
  component: VoteEvent,
  parameters: { layout: 'padded' },
  args: withBill(houseVote),
  beforeEach: () => {
    try {
      localStorage.removeItem(VIEW_KEY);
      localStorage.removeItem(MINE_KEY);
    } catch { /* storage blocked: the stories still run */ }
  },
});

/** A full House roll call, grouped by state: the HTML's own order. */
export const House = meta.story({
  play: async ({ canvasElement, args }) => {
    await expectMicrodata(canvasElement, args);
    await expectOrder(canvasElement, 'state');
  },
});

/** By vote: a column per cast. The members are moved into cast order. */
export const ByVote = meta.story({
  args: { view: 'cast' },
  play: async ({ canvasElement, args }) => {
    await expectOrder(canvasElement, 'cast');
    await expectMicrodata(canvasElement, args);
  },
});

/** By party, D, R, I. */
export const ByParty = meta.story({
  args: { view: 'party' },
  play: async ({ canvasElement }) => expectOrder(canvasElement, 'party'),
});

/** Switching view moves the same elements; the status says what is shown, once. */
export const SwitchingViews = meta.story({
  play: async ({ canvasElement, args, userEvent }) => {
    const canvas = within(canvasElement);
    await ready(canvasElement);
    await userEvent.click(canvas.getByRole('radio', { name: 'By vote' }));
    await expectOrder(canvasElement, 'cast');
    await waitFor(() => expect(canvasElement.querySelector('[data-ve-status]')).toHaveTextContent(
      `By vote: ${args.entries.length} of ${args.entries.length} members`,
    ));
    await expect(canvas.getByRole('radio', { name: 'By vote' })).toHaveFocus();
    await userEvent.click(canvas.getByRole('radio', { name: 'By state' }));
    await expectOrder(canvasElement, 'state');
    await expectMicrodata(canvasElement, args);
  },
});

const shownMembers = (root: HTMLElement) =>
  [...root.querySelectorAll<HTMLElement>('li[itemscope]')].filter((m) => m.checkVisibility());

/** The page chose California: only its delegation shows, by vote, and "By state" is not offered. */
export const PageChoseAState = meta.story({
  args: { state: 'CA' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expectOrder(canvasElement, 'cast');
    await expect(canvas.getByRole('radio', { name: 'By vote' })).toBeChecked();
    await expect(canvas.queryByRole('radio', { name: 'By state' })).toBeNull();
    const shown = shownMembers(canvasElement);
    await expect(shown.length).toBeGreaterThan(0);
    await expect(shown.filter((m) => m.dataset.s !== 'CA')).toEqual([]);
  },
});

/**
 * The page changes its state control while the vote is open, the way the
 * list will: "By state" gives way to "By vote", and comes back when the state
 * is cleared. A view the reader picks themselves stays.
 */
export const PageChangesState = meta.story({
  play: async ({ canvasElement, userEvent }) => {
    const canvas = within(canvasElement);
    const el = canvasElement.querySelector('vfu-vote-event') as HTMLElement & { view: VoteEventView };
    await expectOrder(canvasElement, 'state');

    el.setAttribute('state', 'NY');
    await expectOrder(canvasElement, 'cast');
    await expect(canvas.queryByRole('radio', { name: 'By state' })).toBeNull();
    for (const m of shownMembers(canvasElement)) await expect(m.dataset.s).toBe('NY');

    el.removeAttribute('state');
    await expectOrder(canvasElement, 'state');
    await expect(shownMembers(canvasElement)).toHaveLength(houseVote.entries.length);

    // Chosen by the reader, By party outlasts the page's state.
    await userEvent.click(canvas.getByRole('radio', { name: 'By party' }));
    el.setAttribute('state', 'TX');
    await expectOrder(canvasElement, 'party');
    el.removeAttribute('state');
    await expectOrder(canvasElement, 'party');
  },
});

/** The reader saved New York and pinned two members, and the page chose "only my members". */
export const PageChoseMyMembers = meta.story({
  args: { onlyMine: true },
  beforeEach: () => {
    try { localStorage.setItem(MINE_KEY, JSON.stringify(savedMine)); } catch { /* blocked */ }
  },
  play: async ({ canvasElement }) => {
    await ready(canvasElement);
    const shown = shownMembers(canvasElement);
    await expect(shown.length).toBeGreaterThan(0);
    for (const m of shown) await expect(m).toHaveAttribute('data-mine');
  },
});

/** Neither filter is the vote's own: it has no state control and no "my members" control. */
export const NoFilterControls = meta.story({
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await ready(canvasElement);
    await expect(canvas.queryByRole('combobox')).toBeNull();
    await expect(canvas.queryByRole('checkbox')).toBeNull();
    await expect(canvas.getAllByRole('radio').map((r) => (r as HTMLInputElement).value)).toEqual(['state', 'cast', 'party']);
  },
});

/** A Senate roll call: two senators a state, no districts. */
export const Senate = meta.story({
  args: withBill(senateVote),
  play: async ({ canvasElement, args }) => expectMicrodata(canvasElement, args),
});

/** Unanimous consent: each senator seated that day, a Yea by consent, the kind named. */
export const UnanimousConsent = meta.story({
  args: withBill(consentVote),
  play: async ({ canvasElement, args }) => {
    await expectMicrodata(canvasElement, args);
    await expect(within(canvasElement).getByText(/listed as a Yea by unanimous consent\./)).toBeVisible();
  },
});

/** No member-by-member record at all. */
export const NoRecord = meta.story({
  args: withBill(voiceVote),
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText(/No member-by-member record is kept/)).toBeVisible();
  },
});
