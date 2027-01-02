import preview from '../../../.storybook/preview';
import { expect, within } from 'storybook/test';
import type { VotedCardProps } from '../../types/votedCard';
import VotedCard from './VotedCard.astro';
import { DEFAULT_REAL_VOTE } from './votedRealVoteDefaults';
import { votedResolvedFixtures } from './votedResolvedFixtures';
import { votedSamples } from './votedSamples';
import { readItem, itemsOf, textOf } from '../vote-event/microdata';
import { applyVoteCard, rollVoteCardFields } from '../../utils/memberVoteCard';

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

const S = 'https://schema.org/';

/** A sample with the ids a page passes, so the card can name the vote and the bill. */
const onVote: VotedCardProps = {
  ...votedSamples.medium,
  bioguideId: 'S000033',
  voteId: '119-s-1-188',
  billId: '119-s-550',
  voteDate: '2025-06-10',
  billUrl: '/bills/119-s-550',
};

/** The card read the way a crawler reads it. */
function cardItem(root: HTMLElement) {
  const el = root.querySelector<HTMLElement>('article[itemscope]');
  if (!el) throw new Error('no card item');
  return readItem(el);
}

/**
 * The card's microdata: one member's VoteAction — the same shape as each
 * member inside a vote's VoteEvent — whose object is the chamber's vote,
 * itself on the bill.
 */
export const Microdata = meta.story({
  args: onVote,
  play: async ({ canvasElement }) => {
    const card = cardItem(canvasElement);
    await expect(card.type).toEqual([`${S}VoteAction`]);
    await expect(textOf(card, 'actionOption')).toBe(onVote.schemaActionOption ?? onVote.voteCast);
    await expect(textOf(card, 'actionStatus')).toBe(`${S}CompletedActionStatus`);

    const [person] = itemsOf(card, 'agent');
    await expect(person.type).toEqual([`${S}Person`]);
    await expect(textOf(person, 'identifier')).toBe('S000033');
    await expect(textOf(person, 'jobTitle')).toBe('U.S. Senator');
    await expect(textOf(itemsOf(person, 'affiliation')[0], 'name')).toBe('Independent');
    await expect(textOf(itemsOf(person, 'workLocation')[0], 'name')).toBe('VT');

    const [vote] = itemsOf(card, 'object');
    await expect(vote.type).toEqual([`${S}VoteAction`]);
    await expect(vote.id).toBe('https://votedfor.us/votes/119-s-1-188');
    await expect(textOf(vote, 'identifier')).toBe('119-s-1-188');
    await expect(textOf(vote, 'name')).toBe(onVote.voteTitle);
    await expect(textOf(vote, 'startTime')).toBe('2025-06-10');
    await expect(textOf(itemsOf(vote, 'agent')[0], 'name')).toBe('Senate');

    const [bill] = itemsOf(vote, 'object');
    await expect(bill.type).toEqual([`${S}Legislation`]);
    await expect(bill.id).toBe('https://votedfor.us/bills/119-s-550');
    await expect(textOf(bill, 'name')).toBe(onVote.billTitle);
    await expect(textOf(bill, 'legislationIdentifier')).toBe(onVote.legislationIdentifier);
  },
});

/**
 * The dialog refills one card for every member and vote. Refilled for a
 * representative on a House vote with no date or label known, nothing of the
 * first vote is left: the vote, chamber, bill, office and seat all change, and
 * the date and label are gone rather than wrong.
 */
export const RefilledForAnotherVote = meta.story({
  args: onVote,
  play: async ({ canvasElement }) => {
    applyVoteCard(canvasElement, rollVoteCardFields({
      voteId: '119-h-1-40',
      billId: '119-hr-26',
      bioguideId: 'O000172',
      voteCast: 'Nay',
      voteTitle: 'On Passage',
      billTitle: 'Rules Relief Act',
      nameTitle: 'Rep. Alexandria Ocasio-Cortez',
      party: 'Democrat',
      stateName: 'New York',
      chamber: 'rep',
      state: 'NY',
      district: 14,
      imageUrl: null,
      shareOrigin: 'https://votedfor.us',
    }));
    const card = cardItem(canvasElement);
    await expect(textOf(card, 'actionOption')).toBe('Nay');
    const [person] = itemsOf(card, 'agent');
    await expect([textOf(person, 'identifier'), textOf(person, 'jobTitle'), textOf(itemsOf(person, 'workLocation')[0], 'name')])
      .toEqual(['O000172', 'U.S. Representative', 'NY-14']);
    await expect(textOf(itemsOf(person, 'affiliation')[0], 'name')).toBe('Democrat');
    const [vote] = itemsOf(card, 'object');
    await expect([vote.id, textOf(vote, 'identifier'), textOf(vote, 'name'), textOf(itemsOf(vote, 'agent')[0], 'name')])
      .toEqual(['https://votedfor.us/votes/119-h-1-40', '119-h-1-40', 'On Passage', 'House']);
    await expect(vote.properties.startTime).toBeUndefined();
    const [bill] = itemsOf(vote, 'object');
    await expect([bill.id, textOf(bill, 'name')]).toEqual(['https://votedfor.us/bills/119-hr-26', 'Rules Relief Act']);
    await expect(bill.properties.legislationIdentifier).toBeUndefined();
  },
});
