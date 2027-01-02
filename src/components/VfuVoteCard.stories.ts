/**
 * Card dialog in both contexts: over a vote's roll, and over a member's record.
 */
import preview from '../../.storybook/preview';
import { expect, waitFor } from 'storybook/test';
import VfuVoteCard from './VfuVoteCard.astro';
import { votedSamples } from './social-cards/votedSamples';

interface OpenCardArgs {
  prevHref?: string;
  nextHref?: string;
  shareUrl: string;
  card: { displayName: string };
}

async function expectOpenCard(root: HTMLElement, args: OpenCardArgs) {
  await customElements.whenDefined('vfu-vote-card');
  const dialog = root.querySelector('dialog');
  await waitFor(() => expect(dialog).toHaveAttribute('open'));
  await expect(dialog).toHaveTextContent(args.card.displayName);
  await expect(root.querySelector('[data-prev]')).toHaveAttribute('href', args.prevHref);
  await expect(root.querySelector('[data-next]')).toHaveAttribute('href', args.nextHref);
  await expect(root.querySelector<HTMLInputElement>('dialog input')?.value).toBe(args.shareUrl);
}

const meta = preview.meta({
  title: 'Bills/VfuVoteCard',
  component: VfuVoteCard,
  parameters: { layout: 'padded' },
});

/** Open over the roll — prev/next step adjacent members. */
export const OpenOverRoll = meta.story({
  args: {
    open: true,
    voteId: '119-h-1-184',
    bioguideId: 'R000579',
    closeHref: '/votes/119-h-1-184',
    prevHref: '/votes/119-h-1-184?member=A000055',
    nextHref: '/votes/119-h-1-184?member=S001150',
    shareUrl: 'https://votedfor.us/votes/119-h-1-184/R000579',
    card: votedSamples.short,
  },
  play: async ({ canvasElement, args }) => expectOpenCard(canvasElement, args as OpenCardArgs),
});

/** Open over a member record — prev/next step that member's votes. */
export const OpenOverMember = meta.story({
  args: {
    open: true,
    voteId: '119-h-1-184',
    bioguideId: 'R000579',
    closeHref: '/members/R000579?bill=119-hr-2616',
    prevHref: '/members/R000579?bill=119-hr-2616&vote=119-h-1-183',
    nextHref: '/members/R000579?bill=119-hr-1&vote=119-h-1-190',
    shareUrl: 'https://votedfor.us/votes/119-h-1-184/R000579',
    card: votedSamples.short,
  },
  play: async ({ canvasElement, args }) => expectOpenCard(canvasElement, args as OpenCardArgs),
});
