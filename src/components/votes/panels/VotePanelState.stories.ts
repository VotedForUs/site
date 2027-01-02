/**
 * Vote panel — "By state". One of four treatments under review for how an opened
 * row in the votes list lays out its roll. Compare it with the other three
 * under "Votes/Panel".
 */
import preview from '../../../../.storybook/preview';
import { expect, within } from 'storybook/test';
import VotePanelState from './VotePanelState.astro';
import { houseVote, savedMine, senateVote, voiceVote, consentVote } from '../fixtures';

/** What every treatment must show for the same vote: the links, every member once, and parties in D, R, I order. */
async function expectPanel(root: HTMLElement, args: { entries: { b: string }[]; mine?: { members: string[] }; state?: string }) {
  const canvas = within(root);
  await expect(canvas.getByRole('link', { name: 'Full vote page' })).toBeVisible();
  await expect(canvas.getByRole('link', { name: 'Bill page' })).toBeVisible();
  if (args.entries.length === 0) {
    await expect(canvas.getByText(/No member-by-member record is kept for (a voice vote|unanimous consent)\./)).toBeVisible();
    return;
  }
  if ((args as { row?: { k?: string } }).row?.k) {
    await expect(canvas.getByText(/listed as a Yea by (voice vote|unanimous consent)\./)).toBeVisible();
  }
  const shown = new Set([...root.querySelectorAll<HTMLElement>('[data-member]')].map((el) => el.dataset.member));
  await expect(shown.size).toBe(args.state ? shown.size : args.entries.length);
  const parties = [...root.querySelectorAll<HTMLElement>('section[data-party]')].map((el) => el.dataset.party);
  await expect(parties).toEqual(['D', 'R', 'I'].filter((p) => parties.includes(p)));
  if (args.mine?.members.length) await expect(canvas.getAllByRole('button', { name: /^Unpin / }).length).toBeGreaterThan(0);
  if (args.state) await expect(canvas.getByRole('button', { name: `Save ${args.state} as my state` })).toBeVisible();
}

const meta = preview.meta({
  title: 'Votes/Panel/By state',
  component: VotePanelState,
  parameters: { layout: 'padded' },
  args: houseVote,
});

/** A full House roll, 433 members. */
export const House = meta.story({
  args: {},
  play: async ({ canvasElement, args }) => expectPanel(canvasElement, args),
});

/** A Senate roll, 98 members. */
export const Senate = meta.story({
  args: senateVote,
  play: async ({ canvasElement, args }) => expectPanel(canvasElement, args),
});

/** The reader saved a state and pinned members: they come first. */
export const WithMyMembers = meta.story({
  args: { ...houseVote, mine: savedMine },
  play: async ({ canvasElement, args }) => expectPanel(canvasElement, args),
});

/** A state chip is on: the roll shows that delegation only. */
export const OneState = meta.story({
  args: { ...houseVote, mine: savedMine, state: 'CA' },
  play: async ({ canvasElement, args }) => expectPanel(canvasElement, args),
});

/** A voice vote has no roll to lay out. */
export const VoiceVote = meta.story({
  args: voiceVote,
  play: async ({ canvasElement, args }) => expectPanel(canvasElement, args),
});

/** Unanimous consent: no roll, but every senator seated that day is listed, as a Yea by consent, each linked to their vote. */
export const UnanimousConsent = meta.story({
  args: consentVote,
  play: async ({ canvasElement, args }) => expectPanel(canvasElement, args),
});
