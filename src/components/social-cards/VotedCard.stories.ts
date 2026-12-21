import preview from '../../../.storybook/preview';
import { expect, within } from 'storybook/test';
import type { VotedCardProps } from '../../types/votedCard';
import VotedCard from './VotedCard.astro';
import { DEFAULT_REAL_VOTE } from './votedRealVoteDefaults';
import { votedResolvedFixtures } from './votedResolvedFixtures';
import { votedSamples } from './votedSamples';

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
  title: 'Social Cards/VotedCard',
  component: VotedCard,
  parameters: {
    layout: 'centered',
    backgrounds: {
      options: { 'card-preview': { name: 'Card preview', value: '#2a2a2a' } },
    },
  },
  globals: { backgrounds: { value: 'card-preview' } },
});

export const Short = meta.story({
  args: votedSamples.short,
  play: async ({ canvas, args }) => expectCard(canvas, args as VotedCardProps),
});

export const Medium = meta.story({
  args: votedSamples.medium,
  play: async ({ canvas, args }) => expectCard(canvas, args as VotedCardProps),
});

export const LongBill = meta.story({
  args: votedSamples['long-bill'],
  play: async ({ canvas, args }) => expectCard(canvas, args as VotedCardProps),
});

export const LongLeg = meta.story({
  args: votedSamples['long-leg'],
  play: async ({ canvas, args }) => expectCard(canvas, args as VotedCardProps),
});

export const LongBoth = meta.story({
  args: votedSamples['long-both'],
  play: async ({ canvas, args }) => expectCard(canvas, args as VotedCardProps),
});

export const ProceduralUc = meta.story({
  args: votedSamples['procedural-uc'],
  play: async ({ canvas, args }) => expectCard(canvas, args as VotedCardProps),
});

export const ProceduralVoice = meta.story({
  args: votedSamples['procedural-voice'],
  play: async ({ canvas, args }) => expectCard(canvas, args as VotedCardProps),
});

export const HouseAye = meta.story({
  args: votedSamples['house-aye'],
  play: async ({ canvas, args }) => expectCard(canvas, args as VotedCardProps),
});

export const HouseNo = meta.story({
  args: votedSamples['house-no'],
  play: async ({ canvas, args }) => expectCard(canvas, args as VotedCardProps),
});

export const Present = meta.story({
  args: votedSamples.present,
  play: async ({ canvas, args }) => expectCard(canvas, args as VotedCardProps),
});

export const NotVoting = meta.story({
  args: votedSamples['not-voting'],
  play: async ({ canvas, args }) => expectCard(canvas, args as VotedCardProps),
});

export const MissingHeadshot = meta.story({
  args: votedSamples['missing-headshot'],
  play: async ({ canvas, args }) => expectCard(canvas, args as VotedCardProps),
});

/** Real site data from resolver output (regenerate via generate-voted-resolved-fixtures.ts). */
export const RealData = meta.story({
  args: votedResolvedFixtures.alsobrooksSjres197Yea,
  parameters: {
    docs: {
      description: {
        story: `Fixture from \`resolveLegislatorVoteViewFromFiles\` for ${DEFAULT_REAL_VOTE.voteId} / ${DEFAULT_REAL_VOTE.bioguideId}. Use /social-card-design for live resolver queries.`,
      },
    },
  },
  play: async ({ canvas, args }) => expectCard(canvas, args as VotedCardProps),
});
