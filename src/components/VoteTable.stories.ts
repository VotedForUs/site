/**
 * Both variants of the vote list. The bill variant is every vote on a bill;
 * the member variant adds what one member did about it.
 */
import preview from '../../.storybook/preview';
import { expect } from 'storybook/test';
import VoteTable from './VoteTable.astro';
import { senatorVotes, unanimousConsent, votes, voiceVote } from './memberRecordFixtures';

const meta = preview.meta({
  title: 'Members/VoteTable',
  component: VoteTable,
  parameters: { layout: 'padded' },
});

/** On a bill: chamber, question, result. No cast, because no member is named. */
export const BillVariant = meta.story({
  args: { votes, variant: 'bill' },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('rejected in Senate by Yea-Nay Vote. 48 - 51.', { exact: false })).toBeVisible();
    await expect(canvas.getByText('On the Motion to Proceed')).toBeVisible();
    await expect(canvas.getAllByText('failed')).toHaveLength(2);
  },
});

/** On a member's record: the same rows, plus what they did. */
export const MemberVariant = meta.story({
  args: { votes: senatorVotes, variant: 'member', bioguideId: 'S001150' },
  play: async ({ canvasElement }) => {
    // The member's own cast replaces the outcome on each row.
    const casts = [...canvasElement.querySelectorAll('[data-cast]')].map((el) => el.textContent?.trim());
    await expect(casts).toEqual(['Yea', 'Yea']);
  },
});

/** The row the page is currently showing. */
export const SelectedRow = meta.story({
  args: { votes: senatorVotes, variant: 'member', bioguideId: 'S001150', selectedVoteId: '119-s-2-251' },
  play: async ({ canvasElement }) => {
    const current = canvasElement.querySelectorAll('[aria-current]');
    await expect(current).toHaveLength(1);
    await expect(current[0]).toHaveTextContent('roll 251');
  },
});

/** A single vote is still a list of one. */
export const SingleVote = meta.story({
  args: { votes: votes.slice(0, 1), variant: 'bill' },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('roll 251', { exact: false })).toBeVisible();
    await expect(canvas.queryByText('roll 123', { exact: false })).toBeNull();
  },
});

/**
 * A voice vote has no roll call. The position reads Yea by consent, and the
 * kind is rendered with it — never one without the other.
 */
export const VoiceVoteRow = meta.story({
  args: { votes: voiceVote, variant: 'member', bioguideId: 'S001150' },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Voice Vote')).toBeVisible();
    await expect(canvas.getByText('Yea')).toBeVisible();
    await expect(canvas.queryByText(/roll \d+/)).toBeNull();
  },
});

/** Unanimous consent, under the same rule. */
export const UnanimousConsentRow = meta.story({
  args: { votes: unanimousConsent, variant: 'member', bioguideId: 'S001150' },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Passed Senate with an amendment by Unanimous Consent.', { exact: false })).toBeVisible();
    await expect(canvas.getByText('Unanimous Consent')).toBeVisible();
    await expect(canvas.queryByText(/roll \d+/)).toBeNull();
  },
});
