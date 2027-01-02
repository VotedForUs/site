/**
 * @fileoverview The changelog: one entry per vote data sync.
 *
 * The data workflow (`.github/workflows/votes-data.yml`) saves each sync's
 * summary — the Markdown `vfu votes-sync --summary` writes — as
 * `{data}/changelog/{date}-{runId}.md`, in the same commit as the data it
 * describes. This module reads those files back: the counts, and the vote ids
 * added and corrected. It never characterises a vote; neither does the summary.
 *
 * The summary lists at most 200 ids per kind and then "… N more"; the counts
 * at its head are always the full totals.
 */
import fs from 'node:fs';
import path from 'node:path';
import { VOTES_DATA_DIR } from './votesData.js';

/** What one sync changed, read from its summary. */
export type SyncSummary = {
  /** Congresses the sync covered. */
  congresses: number[];
  /** Votes new to the data. */
  addedCount: number;
  /** Votes whose official record changed at the source. */
  correctedCount: number;
  /** Bills, amendments and other subjects whose files were rebuilt. */
  subjectsCount: number;
  /** Legislator files that changed. */
  legislatorsCount: number;
  /** Ids listed under "Added" (at most 200). */
  added: string[];
  /** Ids listed under "Corrected" (at most 200). */
  corrected: string[];
};

/** One sync, as the changelog shows it. */
export type ChangelogEntry = {
  /** `{date}-{runId}` — the file name and the URL segment. */
  id: string;
  /** The sync's date, YYYY-MM-DD (UTC). */
  date: string;
  /** The workflow run that synced. */
  runId: string;
  summary: SyncSummary;
};

/** The changelog's directory. */
export const CHANGELOG_DIR = path.join(VOTES_DATA_DIR, 'changelog');

const ENTRY_FILE = /^(\d{4}-\d{2}-\d{2})-(\d+)\.md$/;

function count(markdown: string, label: string): number {
  const match = new RegExp(`^- ${label}: (\\d+)$`, 'm').exec(markdown);
  return match ? Number(match[1]) : 0;
}

function idsUnder(markdown: string, heading: string): string[] {
  const start = markdown.indexOf(`\n### ${heading}\n`);
  if (start === -1) return [];
  const section = markdown.slice(start + heading.length + 6).split(/\n###? /)[0];
  return [...section.matchAll(/^- \[?`([^`]+)`/gm)].map((m) => m[1]);
}

/**
 * Read a sync summary.
 *
 * @param markdown - What `vfu votes-sync --summary` wrote
 * @returns Its counts and listed vote ids
 */
export function parseSyncSummary(markdown: string): SyncSummary {
  const congresses = /^## Vote data update \(([^)]*)\)/m.exec(markdown)?.[1]
    .split(',').map((c) => Number(c.trim())).filter(Number.isInteger) ?? [];
  return {
    congresses,
    addedCount: count(markdown, 'Votes added'),
    correctedCount: count(markdown, 'Votes corrected at the source'),
    subjectsCount: count(markdown, 'Subjects rebuilt'),
    legislatorsCount: count(markdown, 'Legislator files changed'),
    added: idsUnder(markdown, 'Added'),
    corrected: idsUnder(markdown, 'Corrected'),
  };
}

function compareRunIds(a: string, b: string): number {
  return a.length - b.length || a.localeCompare(b);
}

/** Newest first: by date, then by run within a date. */
export function orderEntries<T extends Pick<ChangelogEntry, 'date' | 'runId'>>(entries: T[]): T[] {
  return [...entries].sort((a, b) => b.date.localeCompare(a.date) || compareRunIds(b.runId, a.runId));
}

/**
 * Every sync in the changelog, newest first. A file whose name is not
 * `{date}-{runId}.md` is not a sync summary and is left out.
 *
 * @param dir - The changelog directory
 * @returns Entries, newest first; none when there is no directory
 */
export function readChangelog(dir = CHANGELOG_DIR): ChangelogEntry[] {
  if (!fs.existsSync(dir)) return [];
  const entries: ChangelogEntry[] = [];
  for (const file of fs.readdirSync(dir)) {
    const match = ENTRY_FILE.exec(file);
    if (!match) continue;
    entries.push({
      id: file.slice(0, -3),
      date: match[1],
      runId: match[2],
      summary: parseSyncSummary(fs.readFileSync(path.join(dir, file), 'utf8')),
    });
  }
  return orderEntries(entries);
}

function plural(n: number, one: string, many: string): string {
  return `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;
}

/**
 * One line for what a sync changed: "12 votes added · 1 corrected · 3 member files".
 *
 * @param summary - The sync's summary
 * @returns The line, leaving out any part that is zero
 */
export function summaryLine(summary: SyncSummary): string {
  const parts = [
    summary.addedCount && `${plural(summary.addedCount, 'vote', 'votes')} added`,
    summary.correctedCount && `${summary.correctedCount.toLocaleString('en-US')} corrected`,
    summary.legislatorsCount && plural(summary.legislatorsCount, 'member file', 'member files'),
  ].filter(Boolean);
  return parts.length ? parts.join(' · ') : 'no vote changes';
}

/**
 * Which update of its day each entry was, for days that had more than one.
 * A day with a single update has no number: it does not need telling apart.
 *
 * @returns entry id → `{ n, of }`, counting from the day's first run
 */
export function updateNumbers(entries: Pick<ChangelogEntry, 'id' | 'date' | 'runId'>[]): Map<string, { n: number; of: number }> {
  const byDate = new Map<string, typeof entries>();
  for (const entry of entries) {
    const day = byDate.get(entry.date);
    if (day) day.push(entry);
    else byDate.set(entry.date, [entry]);
  }
  const numbers = new Map<string, { n: number; of: number }>();
  for (const day of byDate.values()) {
    if (day.length < 2) continue;
    [...day].sort((a, b) => compareRunIds(a.runId, b.runId))
      .forEach((entry, i) => numbers.set(entry.id, { n: i + 1, of: day.length }));
  }
  return numbers;
}

const month = new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const shortDay = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });

/** "Dec 2" — the date in a row's lead, where the month heading gives the year. */
export function shortDate(date: string): string {
  const parsed = new Date(date);
  return Number.isNaN(parsed.getTime()) ? date : shortDay.format(parsed);
}

export type MonthGroup<T> = { key: string; label: string; entries: T[] };

/** Consecutive entries of one month, as one group. Order is kept. */
export function groupByMonth<T extends Pick<ChangelogEntry, 'date'>>(entries: T[]): MonthGroup<T>[] {
  const groups: MonthGroup<T>[] = [];
  for (const entry of entries) {
    const key = entry.date.slice(0, 7);
    const last = groups[groups.length - 1];
    if (last?.key === key) {
      last.entries.push(entry);
      continue;
    }
    const parsed = new Date(`${key}-01`);
    groups.push({ key, label: Number.isNaN(parsed.getTime()) ? key : month.format(parsed), entries: [entry] });
  }
  return groups;
}
