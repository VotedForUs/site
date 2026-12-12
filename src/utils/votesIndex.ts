/**
 * The built votes list index, read at build time so the home page can render
 * its first week into the HTML. `scripts/build-votes-index.ts` writes it.
 *
 * Each file is read on its own and whatever is missing is null, like
 * `finderIndex.ts`: in dev the files may simply not exist yet.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import type { VoteListRow, VoteMember, VoteWeek } from './votesList.js';

export type BuiltVotesIndex = {
  rows: VoteListRow[] | null;
  members: Record<string, VoteMember> | null;
  firstWeek: VoteWeek | null;
};

function readJson<T>(file: string): T | null {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8')) as T;
  } catch {
    return null;
  }
}

/**
 * @param publicDir - The site's `public/`
 * @returns The rows, the member lookup and week 0, each null when absent
 */
export function readVotesIndex(publicDir = path.join(process.cwd(), 'public')): BuiltVotesIndex {
  const dir = path.join(publicDir, 'votes');
  return {
    rows: readJson<VoteListRow[]>(path.join(dir, 'index.json')),
    members: readJson<Record<string, VoteMember>>(path.join(dir, 'members.json')),
    firstWeek: readJson<VoteWeek>(path.join(dir, 'weeks', '0.json')),
  };
}
