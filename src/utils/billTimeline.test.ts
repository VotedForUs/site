/**
 * A bill's timeline, grouped by day, on real `vfu votes-sync` output. The
 * timeline itself (one line per action, its chamber and votes) is the votes
 * package's: the site only groups it.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { TimelineEntry } from '@votedforus/votes/types';
import { readVotesData } from './votesData.js';
import { groupByDay } from './billTimeline.js';

const data = readVotesData(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../scripts/fixtures/votes'));
const entry = (actionDate: string, text: string): TimelineEntry => ({ actionDate, text } as TimelineEntry);

describe('groupByDay', () => {
  it('puts each consecutive day’s actions under one date, in the order given', () => {
    const days = groupByDay([
      entry('2025-07-04', 'Became Public Law.'),
      entry('2025-07-04T14:00:00Z', 'Signed by President.'),
      entry('2025-07-03', 'Presented to President.'),
    ]);
    assert.deepEqual(days.map((d) => [d.date, d.entries.map((e) => e.text)]), [
      ['2025-07-04', ['Became Public Law.', 'Signed by President.']],
      ['2025-07-03', ['Presented to President.']],
    ]);
  });

  it('keeps every action of a real bill, and each day once', () => {
    const bill = data.bills.get('119-s-254')!;
    const days = groupByDay(bill.timeline);
    assert.equal(days.flatMap((d) => d.entries).length, bill.timeline.length);
    assert.equal(new Set(days.map((d) => d.date)).size, days.length);
  });

  it('is empty for no actions', () => {
    assert.deepEqual(groupByDay([]), []);
  });
});
