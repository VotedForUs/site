/**
 * Fixtures for the member-path stories: a representative, a senator, and the
 * votes behind them.
 *
 * The member list rows (`MemberBill`, the `votes.json` rows) are the small
 * shapes the build emits, written by hand so a story has several bills. The
 * `VoteTable` fixtures are whole vote files, so they are the real `vfu
 * votes-sync` output in `scripts/fixtures/votes`.
 */
import type { BillFile, RollCallVoteFile, UnrecordedVoteFile, VoteFile } from '@votedforus/votes/types';
import houseRollFile from '../../scripts/fixtures/votes/119/votes/119-h-2-123.json';
import senateRollFile from '../../scripts/fixtures/votes/119/votes/119-s-2-251.json';
import consentFile from '../../scripts/fixtures/votes/119/votes/119-s-20251008-s254-uc.json';
import hres1175 from '../../scripts/fixtures/votes/119/bills/119-hres-1175.json';
import sjres197 from '../../scripts/fixtures/votes/119/bills/119-sjres-197.json';
import s254 from '../../scripts/fixtures/votes/119/bills/119-s-254.json';
import type { MemberBill, MemberRecordMember } from './MemberRecord.astro';
import type { VoteTableVote } from './VoteTable.astro';

/** A row of `votes.json`: everything about a vote that is not per-member. */
type VoteRow = {
  i: string; b: string; c: 'house' | 'senate'; r?: number;
  q: string; x?: string; s?: string; d: string;
  k?: 'unanimous-consent' | 'voice';
};

export const representative: MemberRecordMember = {
  bioguide: 'R000579',
  nameTitle: 'Rep. Patrick Ryan (NY-18)',
  name: 'Patrick Ryan',
  party: 'Democrat',
  state: 'NY',
  district: 18,
  type: 'rep',
  imageUrl: '/images/legislators/R000579.jpg',
};

export const senator: MemberRecordMember = {
  bioguide: 'S001150',
  nameTitle: 'Sen. Adam B. Schiff (CA)',
  name: 'Adam B. Schiff',
  party: 'Democrat',
  state: 'CA',
  type: 'sen',
  imageUrl: '/images/legislators/S001150.jpg',
};

/** A member with no headshot on file — the row still has a lead. */
export const withoutHeadshot: MemberRecordMember = {
  bioguide: 'F000485',
  nameTitle: 'Rep. Clay Fuller (GA-14)',
  name: 'Clay Fuller',
  party: 'Republican',
  state: 'GA',
  district: 14,
  type: 'rep',
};

export const bills: MemberBill[] = [
  {
    billId: '119-hr-7008', identifier: 'H.R. 7008',
    title: 'Stop Insider Trading Act', date: '2026-07-22', cast: 'Nay', votes: 2,
  },
  {
    billId: '119-hr-1722', identifier: 'H.R. 1722',
    title: 'Billion Dollar Boondoggle Act', date: '2026-07-22', cast: 'Yea', kind: 'voice', votes: 1,
  },
  {
    billId: '119-hr-1', identifier: 'H.R. 1',
    title: 'One Big Beautiful Bill Act', date: '2025-07-04', cast: 'Yea', votes: 9,
  },
];

export const senateBills: MemberBill[] = [
  {
    billId: '119-s-4465', identifier: 'S. 4465',
    title: 'Lunar Landing Day Act', date: '2026-08-20', cast: 'Yea', kind: 'unanimous-consent', votes: 1,
  },
  {
    billId: '119-hr-1', identifier: 'H.R. 1',
    title: 'One Big Beautiful Bill Act', date: '2025-07-01', cast: 'Yea', votes: 3,
  },
];

const houseRoll = houseRollFile as RollCallVoteFile;
const senateRoll = senateRollFile as RollCallVoteFile;
const consent = consentFile as UnrecordedVoteFile;

/** The timeline line a vote was taken at, as the bill page shows it. */
function actionOf(bill: unknown, vote: VoteFile): string | undefined {
  return (bill as BillFile).timeline.find((entry) => entry.voteIds?.includes(vote.id))?.text;
}

/** Two real roll calls — a House amendment vote and a Senate motion — for the bill variant. */
export const votes: VoteTableVote[] = [
  { vote: senateRoll, actionText: actionOf(sjres197, senateRoll) },
  { vote: houseRoll, actionText: actionOf(hres1175, houseRoll) },
];

/** One senator's record: a roll call and a unanimous-consent vote, newest first. */
export const senatorVotes: VoteTableVote[] = [
  { vote: senateRoll, actionText: actionOf(sjres197, senateRoll), cast: 'Yea' },
  { vote: consent, actionText: actionOf(s254, consent), cast: 'Yea' },
];

/** A vote with no roll call: the position is consent, and the kind says so. */
export const unanimousConsent: VoteTableVote[] = [
  { vote: consent, actionText: actionOf(s254, consent), cast: 'Yea' },
];

/**
 * The same consent vote, recorded as a voice vote: the fixtures hold no voice
 * vote, and this shows the other kind's label.
 */
export const voiceVote: VoteTableVote[] = [
  { vote: { ...consent, id: '119-s-20251008-s254-vv', kind: 'voice' } as UnrecordedVoteFile, actionText: consent.actionText, cast: 'Yea' },
];

/**
 * The same votes in the shape the build emits — `votes.json` rows, and casts
 * as positions in that list. This is what `vfu-member-record` reads, so a
 * story hands it exactly what a fetch would.
 */
const voteIndex: VoteRow[] = [
  {
    i: '119-h-2-280', b: '119-hr-7008', c: 'house', r: 280,
    q: 'On Passage', x: 'On passage Passed by the Yeas and Nays: 232 - 198 (Roll no. 280).',
    s: 'passed', d: '2026-07-22',
  },
  {
    i: '119-h-2-279', b: '119-hr-7008', c: 'house', r: 279,
    q: 'On Motion to Recommit', x: 'On motion to recommit Failed by the Yeas and Nays: 211 - 218 (Roll no. 279).',
    s: 'rejected', d: '2026-07-22',
  },
  {
    i: '119-h-20260722-hr1722-vv', b: '119-hr-1722', c: 'house',
    q: 'On passage Agreed to by voice vote.',
    s: 'passed', d: '2026-07-22', k: 'voice',
  },
  {
    i: '119-h-1-190', b: '119-hr-1', c: 'house', r: 190,
    q: 'On Passage', x: 'On passage Passed by the Yeas and Nays: 218 - 214.',
    s: 'passed', d: '2025-07-04',
  },
  {
    i: '119-s-20260820-s4465-uc', b: '119-s-4465', c: 'senate',
    q: 'Passed Senate without amendment by Unanimous Consent.',
    s: 'passed', d: '2026-08-20', k: 'unanimous-consent',
  },
];

export const memberIndex = {
  votes: voteIndex,
  casts: [[0, 'Nay'], [1, 'Yea'], [2, 'Yea'], [3, 'Yea']] as Array<[number, string]>,
};

export const senateIndex = {
  votes: voteIndex,
  casts: [[4, 'Yea'], [3, 'Yea']] as Array<[number, string]>,
};
