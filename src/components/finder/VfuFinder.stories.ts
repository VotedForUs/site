/**
 * The finder mounted as the pages mount it, with a fixture index nested in
 * the element so no story reaches the network. Each story is a state named in
 * the component's spec, seeded by the query it takes to get there.
 */
import preview from '../../../.storybook/preview';
import { expect, waitFor, within } from 'storybook/test';
import VfuFinder from './VfuFinder.astro';
import { bills, hrOnlyBills, members } from '../../utils/finderMatch/fixtures';
import type { MemberRow } from '../../utils/finderMatch/index';

const index = { members, bills };

/** A delegation big enough to show that every row renders. */
const bigDelegation: MemberRow[] = Array.from({ length: 54 }, (_, i) => ({
  b: `C${String(i).padStart(6, '0')}`,
  n: `Casey Delegate ${i + 1}`,
  s: 'CA',
  d: i + 1,
  p: i % 2 ? 'R' : 'D',
  c: 'house',
  v: 100 + i,
}));

/** Visible result-group labels, e.g. "state delegation3" (label then count). */
const groups = (root: HTMLElement) =>
  [...root.querySelectorAll<HTMLElement>('.group-label')]
    .filter((el) => el.checkVisibility())
    .map((el) => el.textContent?.replace(/\s+/g, ' ').trim());

/** The finder renders its seeded query once the element upgrades. */
async function expectGroups(root: HTMLElement, expected: string[]) {
  await customElements.whenDefined('vfu-finder');
  await waitFor(() => expect(groups(root)).toEqual(expected));
}

/** Matched letters are highlighted in their own element, so names are read from the results' text. */
const results = (root: HTMLElement) => root.querySelector('.finder-results')!;

const field = (root: HTMLElement) => root.querySelector<HTMLInputElement>('input[name="q"]')!;

const meta = preview.meta({
  title: 'Finder/Finder',
  component: VfuFinder,
  parameters: { layout: 'padded' },
  args: { index },
});

/** Nothing typed: the whole membership, and the chips that describe it. */
export const AllMembers = meta.story({
  args: {},
  play: async ({ canvasElement, userEvent }) => {
    await expectGroups(canvasElement, ['all members10']);
    // Every character typed narrows the list.
    await userEvent.type(field(canvasElement), 'ry');
    await waitFor(() => expect(groups(canvasElement)).toEqual(['name1']));
    await expect(results(canvasElement)).toHaveTextContent('Patrick Ryan');
  },
});

/** Nothing typed, bills side: every bill, every type and status chip. */
export const AllBills = meta.story({
  args: { mode: 'bills' },
  play: async ({ canvasElement, canvas }) => {
    await expectGroups(canvasElement, ['all bills17']);
    await expect(canvas.getByText('One Big Beautiful Bill Act')).toBeVisible();
  },
});

/** One character already narrows; every character after it narrows again. */
export const MembersOneLetter = meta.story({
  args: { mode: 'members', query: 'r' },
  play: async ({ canvasElement }) => {
    await expectGroups(canvasElement, ['name9']);
  },
});

export const MembersNarrowing = meta.story({
  args: { mode: 'members', query: 'ry' },
  play: async ({ canvasElement }) => {
    await expectGroups(canvasElement, ['name1']);
    await expect(results(canvasElement)).toHaveTextContent('Patrick Ryan');
  },
});

/** A two-letter query that is both a state code and a name fragment. */
export const MembersStateFirst = meta.story({
  args: { mode: 'members', query: 'ny' },
  play: async ({ canvasElement }) => {
    // The delegation comes first, then names containing the letters.
    await expectGroups(canvasElement, ['state delegation3', 'name1']);
    await expect(results(canvasElement)).toHaveTextContent('Nydia Velazquez');
  },
});

/** A large delegation renders in full — there is no page and no cut-off. */
export const MembersLargeDelegation = meta.story({
  args: { mode: 'members', query: 'ca', index: { members: bigDelegation, bills } },
  play: async ({ canvasElement }) => {
    // No page and no cut-off: the 54th member renders.
    await expectGroups(canvasElement, ['state delegation54']);
    await expect(results(canvasElement)).toHaveTextContent('Casey Delegate 54');
  },
});

/** A bare bill type is a facet: a chip per candidate type, and the bills of
 *  all of them listed together until one is picked. */
export const BillsTypeChips = meta.story({
  args: { mode: 'bills', query: 'h' },
  play: async ({ canvasElement, canvas, userEvent }) => {
    await expectGroups(canvasElement, ['HR · HJRES · HCONRES · HRES14']);
    // Picking a type narrows to it.
    const chip = canvas.getByRole('button', { name: /^HJRES/ });
    await userEvent.click(chip);
    await waitFor(() => expect(chip).toHaveAttribute('aria-pressed', 'true'));
    await waitFor(() => expect(groups(canvasElement)).toEqual(['HR · HJRES · HCONRES · HRES1']));
  },
});

/** One character on the bills side narrows too, rather than emptying the list. */
export const BillsOneLetter = meta.story({
  args: { mode: 'bills', query: 'v' },
  play: async ({ canvasElement }) => {
    await expectGroups(canvasElement, ['matched in the title5']);
  },
});

/** Every candidate type is empty, so the reason renders instead of nothing. */
export const BillsEmptyType = meta.story({
  args: { mode: 'bills', query: 's', index: { members, bills: hrOnlyBills } },
  play: async ({ canvas }) => {
    await customElements.whenDefined('vfu-finder');
    await expect(await canvas.findByText('No S, SJRES, SCONRES, SRES bill has a recorded vote.')).toBeVisible();
  },
});

/** Exact id first, then the ids containing it. */
export const BillsExactId = meta.story({
  args: { mode: 'bills', query: 'hr 26' },
  play: async ({ canvasElement }) => {
    await expectGroups(canvasElement, ['exact match1', 'number contains2']);
  },
});

/** An alias match names the alias, because it is nowhere in the title. */
export const BillsAlias = meta.story({
  args: { mode: 'bills', query: 'obbb' },
  play: async ({ canvasElement, canvas }) => {
    await expectGroups(canvasElement, ['known as1']);
    await expect(canvas.getByText('known as “obbb”', { exact: false })).toBeVisible();
  },
});

/** Nothing matched: no guess, and the other mode is offered when it has one. */
export const EmptyState = meta.story({
  args: { mode: 'members', query: 'veterens' },
  play: async ({ canvasElement, canvas, userEvent }) => {
    await customElements.whenDefined('vfu-finder');
    await expect(await canvas.findByText('Nothing matches “veterens”.', { exact: false })).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: 'Clear the search' }));
    await waitFor(() => expect(field(canvasElement).value).toBe(''));
    await waitFor(() => expect(groups(canvasElement)).toEqual(['all members10']));
  },
});

/**
 * The bills request failed. Members are inline and unaffected — only the bills
 * side can fail at all — so the field still works and the hubs are reachable.
 */
export const BillIndexFailed = meta.story({
  args: { mode: 'bills', query: 'veterans', index: undefined, indexBase: '/finder-missing/' },
  play: async ({ canvasElement }) => {
    await customElements.whenDefined('vfu-finder');
    // The callout is in the markup from the start and shows once the request fails.
    const callout = canvasElement.querySelector<HTMLElement>('[data-finder-failed]')!;
    await waitFor(() => expect(callout).toBeVisible(), { timeout: 5000 });
    await expect(within(callout).getByText('Bill search is unavailable right now.')).toBeVisible();
    await expect(within(callout).getByRole('link', { name: 'All bills' })).toBeVisible();
  },
});
