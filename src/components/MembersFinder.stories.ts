/**
 * The members section: every member, or one chamber's. The chips link between
 * `/members`, `/members/house` and `/members/senate`.
 */
import preview from '../../.storybook/preview';
import { expect } from 'storybook/test';
import MembersFinder from './MembersFinder.astro';
import type { MemberRow } from '../utils/finderMatch/index.js';

const members: MemberRow[] = [
  { b: 'A000055', n: 'Robert B. Aderholt', s: 'AL', d: 4, p: 'R', c: 'house', v: 764 },
  { b: 'R000579', n: 'Patrick Ryan', s: 'NY', d: 18, p: 'D', c: 'house', v: 701 },
  { b: 'S000033', n: 'Bernard Sanders', s: 'VT', p: 'I', c: 'senate', v: 620, k: 'bernie' },
  { b: 'C001056', n: 'John Cornyn', s: 'TX', p: 'R', c: 'senate', v: 615 },
  { b: 'G000001', n: 'Former Member', s: 'OH', d: 2, p: 'R', c: 'house', v: 12, f: 1 },
];

const meta = preview.meta({
  title: 'Members/Members finder',
  component: MembersFinder,
  parameters: { layout: 'padded' },
  args: { index: { members, bills: [] } },
});

export const AllMembers = meta.story({
  args: {},
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('heading', { level: 1, name: 'Members' })).toBeVisible();
    for (const name of ['Robert B. Aderholt', 'Bernard Sanders', 'Former Member']) {
      await expect(await canvas.findByText(name)).toBeVisible();
    }
  },
});

export const House = meta.story({
  args: { chamber: 'house' },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('heading', { level: 1, name: 'United States House of Representatives' })).toBeVisible();
    await expect(await canvas.findByText('Robert B. Aderholt')).toBeVisible();
    await expect(canvas.queryByText('Bernard Sanders')).toBeNull();
  },
});

export const Senate = meta.story({
  args: { chamber: 'senate' },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('heading', { level: 1, name: 'United States Senate' })).toBeVisible();
    await expect(await canvas.findByText('Bernard Sanders')).toBeVisible();
    await expect(canvas.queryByText('Robert B. Aderholt')).toBeNull();
  },
});
