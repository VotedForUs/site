/**
 * A bill's timeline, a day at a time.
 *
 * `vfu votes-sync` already merges the reports Congress.gov makes of each
 * action into one entry, names who acted, and lists the votes taken at it;
 * the page only groups the entries by day.
 */
import type { TimelineEntry } from '@votedforus/votes/types';

export type TimelineDay = { date: string; entries: TimelineEntry[] };

/**
 * @param entries - A bill's `timeline`, oldest first
 * @returns One group per action date, in the same order
 */
export function groupByDay(entries: TimelineEntry[]): TimelineDay[] {
  const days: TimelineDay[] = [];
  for (const entry of entries) {
    const date = entry.actionDate.slice(0, 10);
    const last = days[days.length - 1];
    if (last && last.date === date) last.entries.push(entry);
    else days.push({ date, entries: [entry] });
  }
  return days;
}
