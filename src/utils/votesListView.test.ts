import { describe, it } from 'node:test';
import { strict as assert } from 'node:assert';
import type { BillRow } from './finderMatch/index.js';
import type { VoteListRow } from './votesList.js';
import {
  byCast, byParty, byState, chamberLabel, dateQuery, dayLabel, filterVotes, finalLabel, groupByDay,
  hasFilters, isMine, panelEntries, parseMyMembers, partySplitLabel, partyState, resultLabel,
  searchVotes, statesOn, tallyLabel, timeLabel,
} from './votesListView.js';

const row = (over: Partial<VoteListRow>): VoteListRow => ({
  i: '999-HR-26-1', b: '999-HR-26', c: 'house', q: 'On Passage', d: '2025-02-12', w: 0, ...over,
});

const bill = (over: Partial<BillRow>): BillRow => ({
  i: '999-HR-26', t: 'H.R. 26', n: 26, y: 'hr', h: 'Midnight Rules Relief Act', cites: [], a: [], s: 'passed-house', d: '2025-02-12', v: 1,
  ...over,
});

describe('labels', () => {
  it('names chamber, result, tally and party split', () => {
    assert.equal(chamberLabel('senate'), 'Senate');
    assert.equal(chamberLabel('house'), 'House');
    assert.equal(resultLabel('passed'), 'Passed');
    assert.equal(resultLabel(undefined), '');
    assert.equal(tallyLabel([218, 212, 1, 4]), '218–212');
    assert.equal(partySplitLabel([['R', 216, 2], ['D', 2, 210]]), 'R 216–2 · D 2–210');
  });

  it('reads a day as written and a time in Eastern', () => {
    assert.equal(dayLabel('2026-12-02'), 'Wednesday, December 2, 2026');
    assert.equal(dayLabel('not a day'), 'not a day');
    assert.equal(timeLabel('2026-12-02T21:28:22Z'), '4:28 PM');
    assert.equal(timeLabel(undefined), '');
    assert.equal(timeLabel('nonsense'), '');
  });

  it('tags final chamber votes only', () => {
    assert.equal(finalLabel({ c: 'senate', f: 1 }), 'Final Senate vote');
    assert.equal(finalLabel({ c: 'house' }), '');
  });
});

describe('groupByDay', () => {
  it('keeps list order and starts a group per day', () => {
    const groups = groupByDay([row({ i: 'a', d: '2025-02-12' }), row({ i: 'b', d: '2025-02-12' }), row({ i: 'c', d: '2025-02-11' })]);
    assert.deepEqual(groups.map(g => [g.day, g.rows.map(r => r.i)]), [['2025-02-12', ['a', 'b']], ['2025-02-11', ['c']]]);
  });
});

describe('filterVotes', () => {
  const rows = [
    row({ i: 'h-pass', c: 'house', s: 'passed', f: 1 }),
    row({ i: 'h-fail', c: 'house', s: 'rejected' }),
    row({ i: 's-pass', c: 'senate', s: 'Passed' }),
  ];
  it('narrows by chamber, result and final, together', () => {
    assert.deepEqual(filterVotes(rows, { chamber: 'senate' }).map(r => r.i), ['s-pass']);
    assert.deepEqual(filterVotes(rows, { result: 'passed' }).map(r => r.i), ['h-pass', 's-pass']);
    assert.deepEqual(filterVotes(rows, { final: true }).map(r => r.i), ['h-pass']);
    assert.deepEqual(filterVotes(rows, { chamber: 'house', result: 'rejected' }).map(r => r.i), ['h-fail']);
    assert.equal(filterVotes(rows, {}).length, 3);
  });

  it('knows when any filter is set', () => {
    assert.equal(hasFilters({}), false);
    assert.equal(hasFilters({ final: true }), true);
  });
});

describe('dateQuery', () => {
  const cases: Array<[string, string, boolean]> = [
    ['2026-05-13', '2026-05-13', true],
    ['2026-05', '2026-05-30', true],
    ['may 13', '2026-05-13', true],
    ['May 13, 2025', '2026-05-13', false],
    ['13 may', '2025-05-13', true],
    ['5/13', '2025-05-13', true],
    ['5/13/26', '2026-05-13', true],
    ['sept 3rd', '2025-09-03', true],
    ['may 2026', '2026-05-01', true],
  ];
  for (const [query, day, expected] of cases) {
    it(`"${query}" ${expected ? 'matches' : 'does not match'} ${day}`, () => {
      const test = dateQuery(query);
      assert.ok(test);
      assert.equal(test(day), expected);
    });
  }

  it('is null for anything that is not a date', () => {
    assert.equal(dateQuery('hr 26'), null);
    assert.equal(dateQuery('13/45'), null);
    assert.equal(dateQuery('mayday 4'), null);
  });
});

describe('searchVotes', () => {
  const rows = [
    row({ i: '999-HR-26-1', b: '999-HR-26', r: 40, d: '2025-02-12' }),
    row({ i: '999-S-5-1', b: '999-S-5', c: 'senate', r: 26, d: '2025-03-01' }),
    row({ i: '999-HR-9-1', b: '999-HR-9', r: 77, d: '2025-03-01' }),
  ];
  const bills = [
    bill({}),
    bill({ i: '999-S-5', t: 'S. 5', n: 5, y: 's', h: 'Laken Riley Act', a: ['LRA'] }),
    bill({ i: '999-HR-9', t: 'H.R. 9', n: 9, h: 'Something else' }),
  ];
  const ids = (q: string) => searchVotes(rows, bills, q).map(r => r.i);

  it('returns everything for an empty query', () => assert.equal(ids('  ').length, 3));
  it('matches a bill by id', () => assert.deepEqual(ids('hr 26'), ['999-HR-26-1']));
  it('takes an exact bill id over ids that contain it', () => {
    const more = [...rows, row({ i: '999-HR-260-1', b: '999-HR-260', r: 90 })];
    const moreBills = [...bills, bill({ i: '999-HR-260', t: 'H.R. 260', n: 260, h: 'Another' })];
    assert.deepEqual(searchVotes(more, moreBills, 'hr 26').map(r => r.i), ['999-HR-26-1']);
    assert.deepEqual(searchVotes(more, moreBills, 'hr 2').map(r => r.i).sort(), ['999-HR-26-1', '999-HR-260-1']);
  });
  it('matches a bill by title words', () => assert.deepEqual(ids('laken'), ['999-S-5-1']));
  it('matches a bill by nickname', () => assert.deepEqual(ids('lra'), ['999-S-5-1']));
  it('matches a roll call', () => assert.deepEqual(ids('roll 77'), ['999-HR-9-1']));
  it('matches a bare number as roll or bill number', () => assert.deepEqual(ids('26').sort(), ['999-HR-26-1', '999-S-5-1']));
  it('matches a date', () => assert.deepEqual(ids('march 1'), ['999-S-5-1', '999-HR-9-1']));
});

describe('panel entries', () => {
  const members = {
    A000055: ['Aderholt', 'Robert B. Aderholt', 'R', 'AL', 4] as [string, string, string, string, number],
    R000579: ['Ryan', 'Patrick Ryan', 'D', 'NY', 18] as [string, string, string, string, number],
    S000033: ['Sanders', 'Bernard Sanders', 'I', 'VT'] as [string, string, string, string],
    C000001: ['Cole', 'Tom Cole', 'R', 'OK', 4] as [string, string, string, string, number],
  };
  const entries = panelEntries(
    [['R000579', 'Yea'], ['A000055', 'Nay'], ['S000033', 'Yea'], ['C000001', 'Yea'], ['Z999999', 'Not Voting']],
    members,
  );

  it('joins names and sorts by surname, keeping unknown members by id', () => {
    assert.deepEqual(entries.map(e => e.last), ['Aderholt', 'Cole', 'Ryan', 'Sanders', 'Z999999']);
    assert.equal(entries.find(e => e.b === 'Z999999')?.p, '');
    assert.equal(partyState(entries[2]), 'D-NY');
    assert.equal(partyState(entries[4]), '?-??');
    assert.equal(entries.find(e => e.b === 'S000033')?.d, undefined);
  });

  it('groups by cast in cast order, each by party then surname', () => {
    assert.deepEqual(byCast(entries).map(g => [g.cast, g.entries.map(e => e.last)]), [
      ['Yea', ['Ryan', 'Sanders', 'Cole']],
      ['Nay', ['Aderholt']],
      ['Not Voting', ['Z999999']],
    ]);
  });

  it('groups by state A–Z, by district within', () => {
    assert.deepEqual(byState(entries).map(g => g.state), ['', 'AL', 'NY', 'OK', 'VT']);
    assert.deepEqual(statesOn(entries), ['AL', 'NY', 'OK', 'VT']);
  });

  it('groups by party and picks out who voted against most of their party', () => {
    const parties = byParty(entries);
    const r = parties.find(p => p.party === 'R');
    assert.equal(parties[0].party, 'R');
    assert.equal(r?.majority, null); // 1 Yea, 1 Nay: no majority, no one against it
    assert.deepEqual(r?.against, []);
    const lopsided = byParty(panelEntries([['A000055', 'Nay'], ['C000001', 'Yea'], ['X1', 'Yea']], {
      ...members, X1: ['Xavier', 'X Xavier', 'R', 'TX', 1],
    }));
    assert.equal(lopsided[0].majority, 'Yea');
    assert.deepEqual(lopsided[0].against.map(e => e.last), ['Aderholt']);
  });
});

describe('my members', () => {
  it('matches a pinned member or anyone from the saved state', () => {
    assert.equal(isMine({ b: 'A', s: 'NY' }, { members: ['A'] }), true);
    assert.equal(isMine({ b: 'B', s: 'NY' }, { state: 'NY', members: [] }), true);
    assert.equal(isMine({ b: 'B', s: 'CA' }, { state: 'NY', members: ['A'] }), false);
  });

  it('reads storage defensively', () => {
    assert.deepEqual(parseMyMembers(null), { members: [] });
    assert.deepEqual(parseMyMembers('not json'), { members: [] });
    assert.deepEqual(parseMyMembers('{"state":"NY","members":["A",3]}'), { state: 'NY', members: ['A'] });
    assert.deepEqual(parseMyMembers('{"state":"New York"}'), { members: [] });
  });
});
