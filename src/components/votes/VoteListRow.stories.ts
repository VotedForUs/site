/**
 * One vote in the list: a roll call with its tally and party split, a final
 * chamber vote, and a voice vote.
 */
import preview from '../../../.storybook/preview';
import { expect } from 'storybook/test';
import VoteListRow from './VoteListRow.astro';
import { fixtureBills, houseVote, senateVote, voiceVote } from './fixtures';

const billOf = (id: string) => fixtureBills.find((b) => b.i === id);

const text = (root: HTMLElement, selector: string) => root.querySelector(selector)?.textContent?.trim();

const meta = preview.meta({
  title: 'Votes/Row',
  component: VoteListRow,
  parameters: { layout: 'padded' },
  args: { row: houseVote.row, bill: billOf(houseVote.row.b) },
});

export const RollCall = meta.story({
  args: {},
  play: async ({ canvasElement }) => {
    await expect(text(canvasElement, '.row-id')).toBe('H.R. 4382');
    await expect(text(canvasElement, '.vote-tally')).toBe('410–0');
    // Parties always read D, R, I.
    await expect(text(canvasElement, '.vote-split')).toBe('D 207–0 · R 202–0 · I 1–0');
    await expect(text(canvasElement, '.vote-roll')).toBe('Roll 338');
  },
});

export const FinalChamberVote = meta.story({
  args: { row: { ...senateVote.row, f: 1 }, bill: billOf(senateVote.row.b) },
  play: async ({ canvasElement }) => {
    await expect(text(canvasElement, '.final-tag')).toMatch(/final senate vote/i);
    await expect(text(canvasElement, '.vote-split')).toBe('D 0–34 · R 51–0 · I 0–2');
  },
});

export const Voice = meta.story({
  args: { row: voiceVote.row, bill: billOf(voiceVote.row.b) },
  play: async ({ canvasElement }) => {
    await expect(text(canvasElement, '.vote-kind')).toBe('Voice vote');
    await expect(canvasElement.querySelector('.vote-roll, .vote-tally, .vote-split')).toBeNull();
  },
});

/** A bill the finder index does not hold: the id stands in for the title. */
export const UnknownBill = meta.story({
  args: { row: houseVote.row, bill: undefined },
  play: async ({ canvasElement, args }) => {
    await expect(text(canvasElement, '.row-id')).toBe(args.row.b);
    await expect(text(canvasElement, '.vote-bill-title')).toBe('');
  },
});
