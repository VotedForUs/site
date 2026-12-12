/**
 * The member path, one story per state, all from fixtures — no collection is
 * read and no route is involved, which is the point of the component taking
 * resolved props.
 *
 * The selected states mount the real element with its data inline, so a story
 * exercises the same code a reader does rather than a mock of its output.
 */
import preview from '../../.storybook/preview';
import { expect, waitFor } from 'storybook/test';
import MemberRecord from './MemberRecord.astro';
import {
  bills,
  memberIndex,
  representative,
  senateBills,
  senateIndex,
  senator,
  withoutHeadshot,
} from './memberRecordFixtures';

const meta = preview.meta({
  title: 'Members/MemberRecord',
  component: MemberRecord,
  parameters: { layout: 'padded' },
});

/** A member and the bills they have voted on, newest first. */
export const RepresentativeBills = meta.story({
  args: { member: representative, bills },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('heading', { level: 1, name: 'Rep. Patrick Ryan' })).toBeVisible();
    await expect(canvas.getAllByText('Democrat, New York, NY-18')[0]).toBeVisible();
    for (const id of ['H.R. 7008', 'H.R. 1722', 'H.R. 1']) await expect(canvas.getByText(id)).toBeVisible();
  },
});

/** A senator's record — the same shape, no district in the subtitle. */
export const SenatorBills = meta.story({
  args: { member: senator, bills: senateBills },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('heading', { level: 1, name: 'Sen. Adam B. Schiff' })).toBeVisible();
    // A consent cast reads Yea, and never without its kind.
    await expect(canvas.getByText('Unanimous Consent')).toBeVisible();
  },
});

/** A member with no headshot on file. */
export const NoHeadshot = meta.story({
  args: { member: withoutHeadshot, bills },
  play: async ({ canvas, canvasElement }) => {
    await expect(canvas.getByRole('heading', { level: 1, name: 'Rep. Clay Fuller' })).toBeVisible();
    await expect(canvasElement.querySelector('h1')?.closest('header, section, div')?.querySelector('img[src]')).toBeFalsy();
  },
});

/** A bill picked: the list folds to that one line, their votes follow it. */
export const BillSelected = meta.story({
  args: { member: representative, bills, selected: '119-hr-7008', index: memberIndex },
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole('link', { name: /all bills Rep\. Patrick Ryan voted on/ })).toBeVisible();
    await expect(await canvas.findByText(/how Rep\. Patrick Ryan voted/i)).toBeVisible();
    await expect(await canvas.findByText(/Passed by the Yeas and Nays: 232 - 198 \(Roll no\. 280\)\./)).toBeVisible();
  },
});

/** A voice vote: the cast reads Yea, and the kind is named with it. */
export const VoiceVote = meta.story({
  args: { member: representative, bills, selected: '119-hr-1722', index: memberIndex },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText(/Agreed to by voice vote\./)).toBeVisible();
  },
});

/** Unanimous consent, in the Senate, under the same rule. */
export const UnanimousConsent = meta.story({
  args: { member: senator, bills: senateBills, selected: '119-s-4465', index: senateIndex },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText(/how Sen\. Adam B\. Schiff voted/i)).toBeVisible();
    await expect(await canvas.findByText(/Passed Senate without amendment by Unanimous Consent\./)).toBeVisible();
  },
});

/** A member with no recorded votes at all. */
export const NoBills = meta.story({
  args: { member: representative, bills: [] },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('0 bills')).toBeVisible();
    await expect(canvas.queryByText('H.R. 7008')).toBeNull();
  },
});

/** In-place card over a selected bill — prev/next stay on this member. */
export const VoteCardOpen = meta.story({
  args: { member: representative, bills, selected: '119-hr-7008', selectedVote: '119-h-2-280', index: memberIndex },
  play: async ({ canvasElement }) => {
    await customElements.whenDefined('vfu-vote-card');
    const dialog = canvasElement.querySelector('dialog');
    await waitFor(() => expect(dialog).toHaveAttribute('open'));
    await expect(dialog).toHaveTextContent('Rep. Patrick Ryan');
  },
});
