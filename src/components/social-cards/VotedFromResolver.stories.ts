import preview from '../../../.storybook/preview';
import { expect, within } from 'storybook/test';
import type { VotedCardProps } from '../../types/votedCard';
import { votedSamples, type VotedSampleKey } from './votedSamples';
import VotedFromResolver from './VotedFromResolver.astro';
import { votedResolverStoryFixtures } from './votedResolverStoryFixtures';

type Canvas = ReturnType<typeof within>;
const words = (text: string) => new RegExp(text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');

/** The card names the member, what they did and the bill — all from its props. */
async function expectCard(canvas: Canvas, card: Pick<VotedCardProps, 'displayName' | 'voteVerb' | 'actionLabel' | 'billTitle'>) {
  await expect(canvas.getByText(card.displayName)).toBeVisible();
  await expect(canvas.getAllByText(words(card.voteVerb)).length).toBeGreaterThan(0);
  await expect(canvas.getAllByText(words(card.actionLabel)).length).toBeGreaterThan(0);
  await expect(canvas.getAllByText(card.billTitle).length).toBeGreaterThan(0);
  await expect(canvas.getByText('VOTEDFOR')).toBeVisible();
}

const meta = preview.meta({
  title: 'Social Cards/Voted (resolved)',
  component: VotedFromResolver,
  parameters: {
    layout: 'centered',
    backgrounds: {
      options: { 'card-preview': { name: 'Card preview', value: '#2a2a2a' } },
    },
  },
  globals: { backgrounds: { value: 'card-preview' } },
  argTypes: {
    voteId: { control: 'text', description: 'Recorded vote id from bill JSON (e.g. 119-HR-1041-2).' },
    bioguideId: { control: 'text', description: 'Legislator bioguide id (e.g. S000033).' },
    fallback: {
      control: 'select',
      options: Object.keys(votedResolverStoryFixtures),
      description: 'Static sample used when resolver lookup fails.',
    },
  },
});

export const Short = meta.story({
  args: votedResolverStoryFixtures.short,
  play: async ({ canvas, args }) => expectCard(canvas, votedSamples[args.fallback as VotedSampleKey]),
});

export const Medium = meta.story({
  args: votedResolverStoryFixtures.medium,
  play: async ({ canvas, args }) => expectCard(canvas, votedSamples[args.fallback as VotedSampleKey]),
});

export const LongBill = meta.story({
  args: votedResolverStoryFixtures['long-bill'],
  play: async ({ canvas, args }) => expectCard(canvas, votedSamples[args.fallback as VotedSampleKey]),
});

export const LongLeg = meta.story({
  args: votedResolverStoryFixtures['long-leg'],
  play: async ({ canvas, args }) => expectCard(canvas, votedSamples[args.fallback as VotedSampleKey]),
});

export const LongBoth = meta.story({
  args: votedResolverStoryFixtures['long-both'],
  play: async ({ canvas, args }) => expectCard(canvas, votedSamples[args.fallback as VotedSampleKey]),
});

export const ProceduralUc = meta.story({
  args: votedResolverStoryFixtures['procedural-uc'],
  play: async ({ canvas, args }) => expectCard(canvas, votedSamples[args.fallback as VotedSampleKey]),
});

export const ProceduralVoice = meta.story({
  args: votedResolverStoryFixtures['procedural-voice'],
  play: async ({ canvas, args }) => expectCard(canvas, votedSamples[args.fallback as VotedSampleKey]),
});

export const HouseAye = meta.story({
  args: votedResolverStoryFixtures['house-aye'],
  play: async ({ canvas, args }) => expectCard(canvas, votedSamples[args.fallback as VotedSampleKey]),
});

export const HouseNo = meta.story({
  args: votedResolverStoryFixtures['house-no'],
  play: async ({ canvas, args }) => expectCard(canvas, votedSamples[args.fallback as VotedSampleKey]),
});
