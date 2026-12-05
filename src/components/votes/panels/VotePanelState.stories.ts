/**
 * Vote panel — "By state". One of four treatments under review for how an opened
 * row in the votes list lays out its roll. Compare it with the other three
 * under "Votes/Panel".
 */
import preview from '../../../../.storybook/preview';
import type { AstroComponentFactory } from '@storybook-astro/renderer/types';
import VotePanelState from './VotePanelState.astro';
import { houseVote, savedMine, senateVote, voiceVote } from '../fixtures';

const meta = preview.meta({
  title: 'Votes/Panel/By state',
  component: VotePanelState as unknown as AstroComponentFactory,
  parameters: { layout: 'padded' },
  args: houseVote,
});

/** A full House roll, 433 members. */
export const House = meta.story({ args: {} });

/** A Senate roll, 98 members. */
export const Senate = meta.story({ args: senateVote });

/** The reader saved a state and pinned members: they come first. */
export const WithMyMembers = meta.story({ args: { ...houseVote, mine: savedMine } });

/** A state chip is on: the roll shows that delegation only. */
export const OneState = meta.story({ args: { ...houseVote, mine: savedMine, state: 'CA' } });

/** A voice vote has no roll to lay out. */
export const VoiceVote = meta.story({ args: voiceVote });
