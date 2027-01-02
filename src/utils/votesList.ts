/**
 * Shapes of the votes list index (`public/votes/`), and the readers the page
 * and the panel use. `scripts/build-votes-index.ts` writes the files.
 *
 * Keyed by single letters like the finder index: `index.json` ships to every
 * reader of the home page, and search covers all of it.
 */

/** Voting days per week file — and per press of "show more". */
export const DAYS_PER_WEEK = 7;

/** Package `recordType` values that have no per-member roll. */
export type VoteListKind = 'unanimous-consent' | 'voice';

/** `[yea, nay, present, not voting]`. */
export type VoteTally = [number, number, number, number];

/** `[party letter, yea, nay]`, in {@link comparePartyLetters} order. */
export type PartySplit = Array<[string, number, number]>;

/** The fixed order parties are listed in: Democrats, Republicans, Independents, then any other letter A–Z. */
export const PARTY_ORDER = ['D', 'R', 'I'] as const;

/** Sort comparator for party letters in {@link PARTY_ORDER}. A fixed order, never by size. */
export function comparePartyLetters(a: string, b: string): number {
  const rank = (p: string) => {
    const i = (PARTY_ORDER as readonly string[]).indexOf(p);
    return i < 0 ? PARTY_ORDER.length : i;
  };
  return rank(a) - rank(b) || a.localeCompare(b);
}

/** One recorded vote in the list. Bill titles and ids join from the finder's `bills.json`. */
export type VoteListRow = {
  i: string;   // vote id: 119-HR-2616-184
  b: string;   // bill id: 119-HR-2616
  c: 'house' | 'senate';
  r?: number;  // roll number; absent with no roll call
  q: string;   // the question, editorial copy where one is authored
  s?: string;  // result
  d: string;   // the day it is listed under, YYYY-MM-DD
  t?: string;  // ISO time, when the data carries one
  k?: VoteListKind; // UC/voice only
  f?: 1;       // final chamber vote
  y?: VoteTally;  // roll calls only
  p?: PartySplit; // roll calls only
  w: number;   // which `weeks/{w}.json` holds its member positions
};

/**
 * `[surname, full name, party letter, state, district?, portrait?]` — `members.json`.
 * District is `null` when there is none and a portrait follows; portrait is `1`
 * when the site serves one at `/images/legislators/{bioguide}.jpg`.
 */
export type VoteMember = [string, string, string, string, (number | null)?, 1?];

/** One cast code per roster seat. */
export type CastCode = 'Y' | 'N' | 'P' | 'V' | '-';

/** Cast code → the cast the package writes. `-` means not on this roll. */
export const CAST_NAMES: Record<Exclude<CastCode, '-'>, string> = {
  Y: 'Yea',
  N: 'Nay',
  P: 'Present',
  V: 'Not Voting',
};

/**
 * Member positions for one week of the list.
 *
 * `r` holds each chamber's roster for the week, `v` one string per roll call
 * whose characters line up with that chamber's roster. Positional, because
 * repeating every bioguide id on every vote would make each week ~5× larger.
 */
export type VoteWeek = {
  r: { house: string[]; senate: string[] };
  v: Record<string, string>;
};

/** The letter for a cast; anything unrecognised reads as not on the roll. */
export function castCode(cast: string | undefined): CastCode {
  switch (cast) {
    case 'Yea':
    case 'Aye':
      return 'Y';
    case 'Nay':
    case 'No':
      return 'N';
    case 'Present':
      return 'P';
    case 'Not Voting':
      return 'V';
    default:
      return '-';
  }
}

/**
 * One vote's casts out of its week file.
 *
 * @param week - The week file holding the vote
 * @param row - The vote's list row (for its id and chamber)
 * @returns `[bioguide id, cast]` in roster order, or `[]` for a vote with no roll
 */
export function castsForVote(week: VoteWeek, row: Pick<VoteListRow, 'i' | 'c'>): Array<[string, string]> {
  const codes = week.v[row.i];
  if (!codes) return [];
  const roster = week.r[row.c];
  const casts: Array<[string, string]> = [];
  for (let n = 0; n < roster.length; n++) {
    const code = codes[n] as CastCode | undefined;
    if (code && code !== '-') casts.push([roster[n], CAST_NAMES[code]]);
  }
  return casts;
}
