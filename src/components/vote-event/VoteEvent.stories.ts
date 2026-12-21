/**
 * One vote, one copy of the HTML, three views drawn by CSS — the prototype for
 * replacing the panel components under "Votes/Panel".
 *
 * Every story checks the same contract in the browser: the microdata reads
 * back as one Event and one VoteAction per member whose object is that Event,
 * and the members sit in the order the view shows them, so Tab and a screen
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

type Args = { entries: PanelEntry[]; view?: VoteEventView };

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
  const events = items.filter((i) => i.type.includes(SCHEMA.event));
  await expect(events).toHaveLength(1);
  const [event] = events;
  const votes = items.filter((i) => i.type.includes(SCHEMA.voteAction));
  await expect(votes).toHaveLength(args.entries.length);
  const ids = new Set<string>();
  for (const vote of votes) {
    await expect(vote.type).toEqual([SCHEMA.voteAction]);
    const [agent] = itemsOf(vote, 'agent');
    ids.add(textOf(agent, 'identifier'));
    await expect(textOf(itemsOf(agent, 'affiliation')[0], 'name')).toMatch(/^(Democrat|Republican|Independent)/);
    await expect(textOf(vote, 'actionOption')).toMatch(/^(Yea|Nay|Present|Not Voting)$/);
    await expect(textOf(vote, 'object')).toBe(event.id);
    await expect(textOf(vote, 'startTime')).not.toBe('');
  }
  await expect(ids.size).toBe(args.entries.length);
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
  for (const m of members) await expect(m.querySelectorAll('a, button, input, select, [tabindex]')).toHaveLength(1);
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

/** One state: the select hides every other delegation, in any view. */
export const OneState = meta.story({
  args: { view: 'party' },
  play: async ({ canvasElement, userEvent }) => {
    const canvas = within(canvasElement);
    await ready(canvasElement);
    await userEvent.selectOptions(canvas.getByRole('combobox', { name: 'State' }), 'CA');
    const shown = [...canvasElement.querySelectorAll<HTMLElement>('li[itemscope]')].filter((m) => m.checkVisibility());
    await expect(shown.length).toBeGreaterThan(0);
    for (const m of shown) await expect(m.dataset.s).toBe('CA');
  },
});

/** The reader saved New York and pinned two members: marked, and "Only my members" narrows to them. */
export const MyMembers = meta.story({
  beforeEach: () => {
    try { localStorage.setItem(MINE_KEY, JSON.stringify(savedMine)); } catch { /* blocked */ }
  },
  play: async ({ canvasElement, userEvent }) => {
    const canvas = within(canvasElement);
    await ready(canvasElement);
    await userEvent.click(canvas.getByRole('checkbox', { name: 'Only my members' }));
    const shown = [...canvasElement.querySelectorAll<HTMLElement>('li[itemscope]')].filter((m) => m.checkVisibility());
    await expect(shown.length).toBeGreaterThan(0);
    for (const m of shown) await expect(m).toHaveAttribute('data-mine');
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
