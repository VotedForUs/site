/**
 * The votes list as the home page renders it, over a small index: search,
 * toggles, and one week of rows grouped by day.
 */
import preview from '../../../.storybook/preview';
import { expect, waitFor } from 'storybook/test';
import VotesList from './VotesList.astro';
import { fixtureBills, houseVote, senateVote, voiceVote } from './fixtures';
import { castCode, type VoteMember, type VoteWeek } from '../../utils/votesList.js';

const rows = [voiceVote.row, senateVote.row, houseVote.row].map((row) => ({ ...row, w: 0 }));
const members: Record<string, VoteMember> = {};
const roster = { house: [] as string[], senate: [] as string[] };
const firstWeek: VoteWeek = { r: roster, v: {} };
for (const { row, entries } of [houseVote, senateVote]) {
  for (const e of entries) {
    members[e.b] = e.d != null ? [e.last, e.full, e.p, e.s, e.d] : [e.last, e.full, e.p, e.s];
    roster[row.c].push(e.b);
  }
  firstWeek.v[row.i] = entries.map((e) => castCode(e.cast)).join('');
}

const meta = preview.meta({
  title: 'Votes/List',
  component: VotesList,
  parameters: { layout: 'padded' },
  args: { votes: { rows, members, firstWeek }, bills: fixtureBills },
});

export const FirstWeek = meta.story({
  args: {},
  play: async ({ canvasElement, userEvent }) => {
    await customElements.whenDefined('vfu-votes-list');
    const toggles = [...canvasElement.querySelectorAll<HTMLElement>('[data-vote-toggle]')];
    await expect(toggles).toHaveLength(3);
    const panelOf = (toggle: HTMLElement) => toggle.closest('[data-vote-row]')!.querySelector('[data-vote-panel]')!;
    // A row opens in place…
    await userEvent.click(toggles[1]);
    await waitFor(() => expect(toggles[1]).toHaveAttribute('aria-expanded', 'true'));
    await waitFor(() => expect(panelOf(toggles[1])).toBeVisible());
    // …and opening another closes it: one open at a time.
    await userEvent.click(toggles[2]);
    await waitFor(() => expect(toggles[2]).toHaveAttribute('aria-expanded', 'true'));
    await expect(toggles[1]).toHaveAttribute('aria-expanded', 'false');
    await expect(panelOf(toggles[1])).not.toBeVisible();
  },
});

export const Unavailable = meta.story({
  args: { votes: { rows: null, members: null, firstWeek: null } },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('The list of votes is unavailable right now.', { exact: false })).toBeVisible();
  },
});
