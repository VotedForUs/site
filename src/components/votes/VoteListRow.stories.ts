/**
 * One vote in the list: a roll call with its tally and party split, a final
 * chamber vote, and a voice vote.
 */
import preview from '../../../.storybook/preview';
import type { AstroComponentFactory } from '@storybook-astro/renderer/types';
import VoteListRow from './VoteListRow.astro';
import { fixtureBills, houseVote, senateVote, voiceVote } from './fixtures';

const billOf = (id: string) => fixtureBills.find((b) => b.i === id);

const meta = preview.meta({
  title: 'Votes/Row',
  component: VoteListRow as unknown as AstroComponentFactory,
  parameters: { layout: 'padded' },
  args: { row: houseVote.row, bill: billOf(houseVote.row.b) },
});

export const RollCall = meta.story({ args: {} });

export const FinalChamberVote = meta.story({ args: { row: { ...senateVote.row, f: 1 }, bill: billOf(senateVote.row.b) } });

export const Voice = meta.story({ args: { row: voiceVote.row, bill: billOf(voiceVote.row.b) } });

/** A bill the finder index does not hold: the id stands in for the title. */
export const UnknownBill = meta.story({ args: { row: houseVote.row } });
