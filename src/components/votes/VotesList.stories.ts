/**
 * The votes list as the home page renders it, over a small index: search,
 * toggles, and one week of rows grouped by day.
 */
import preview from '../../../.storybook/preview';
import type { AstroComponentFactory } from '@storybook-astro/renderer/types';
import VotesList from './VotesList.astro';
import { fixtureBills, houseVote, senateVote, voiceVote } from './fixtures';
import { castCode, type VoteMember, type VoteWeek } from '../../utils/votesList.js';

const rows = [voiceVote.row, senateVote.row, houseVote.row].map((row) => ({ ...row, w: 0 }));
const members: Record<string, VoteMember> = {};
const roster = { house: [] as string[], senate: [] as string[] };
const firstWeek: VoteWeek = { r: roster, v: {} };
for (const { row, entries } of [houseVote, senateVote]) {
  for (const e of entries) {
    members[e.b] = e.d != null ? [e.last, e.full, e.p, e.s, e.d] : [e.last, e.full, e.p, e.s];
    roster[row.c].push(e.b);
  }
  firstWeek.v[row.i] = entries.map((e) => castCode(e.cast)).join('');
}

const meta = preview.meta({
  title: 'Votes/List',
  component: VotesList as unknown as AstroComponentFactory,
  parameters: { layout: 'padded' },
  args: { votes: { rows, members, firstWeek }, bills: fixtureBills },
});

export const FirstWeek = meta.story({ args: {} });

export const Unavailable = meta.story({ args: { votes: { rows: null, members: null, firstWeek: null } } });
