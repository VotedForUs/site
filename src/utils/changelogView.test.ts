import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  changeGroups, changeTotal, groupByMonth, normalizeBillId, orderEntries, parseBillRef,
  resolveBill, resolveMember, shortDate, summaryLine, updateNumbers,
  type ChangelogData, type ChangelogEntry,
} from './changelogView.js';
import type { BillRow, MemberRow } from './finderMatch/index.js';

function data(overrides: { date?: string; runId?: string; bills?: Partial<ChangelogData['bills']>; legislators?: Partial<ChangelogData['legislators']> } = {}): ChangelogData {
  return {
    date: overrides.date ?? '2026-12-02',
    runId: overrides.runId ?? '46782430725',
    legislators: { added: [], updated: [], removed: [], ...overrides.legislators },
    bills: { added: [], updated: [], newLaws: [], withNewVotes: [], ...overrides.bills },
  };
}

const entry = (date: string, runId: string): ChangelogEntry => ({ id: `${date}-${runId}`, data: data({ date, runId }) });

describe('bill references', () => {
  it('reads a bare id and a rich row alike, in one spelling', () => {
    assert.equal(normalizeBillId('119-hr-1'), '119-HR-1');
    assert.equal(normalizeBillId('not-an-id'), 'not-an-id');
    assert.deepEqual(parseBillRef('119-hjres-3'), { id: '119-HJRES-3' });
    assert.deepEqual(parseBillRef({ id: '119-S-5', title: 'Laken Riley Act' }), { id: '119-S-5', title: 'Laken Riley Act' });
  });
});

describe('changeGroups / summaryLine / changeTotal', () => {
  const update = data({
    bills: { newLaws: ['119-HR-1'], updated: ['119-S-5', { id: '119-hr-22' }], withNewVotes: ['119-HR-1'] },
    legislators: { updated: ['A000055'] },
  });

  it('orders the kinds most newsworthy first and leaves empty ones out', () => {
    assert.deepEqual(changeGroups(update).map(g => [g.label, g.ids]), [
      ['became law', ['119-HR-1']],
      ['new recorded votes', ['119-HR-1']],
      ['bills updated', ['119-S-5', '119-HR-22']],
      ['members updated', ['A000055']],
    ]);
  });

  it('says what changed in counts, singular where it is one', () => {
    assert.equal(summaryLine(update), '1 new law · 1 bill with new votes · 2 bills updated · 1 member updated');
    assert.equal(changeTotal(update), 5);
  });

  it('says so when nothing changed', () => {
    assert.equal(summaryLine(data()), 'no changes');
    assert.equal(changeTotal(data()), 0);
    assert.deepEqual(changeGroups(data()), []);
  });
});

describe('orderEntries / updateNumbers', () => {
  it('puts the newest first, comparing run ids as numbers', () => {
    const ordered = orderEntries([entry('2026-11-30', '999'), entry('2026-12-01', '999'), entry('2026-12-01', '1000')]);
    assert.deepEqual(ordered.map(e => e.id), ['2026-12-01-1000', '2026-12-01-999', '2026-11-30-999']);
  });

  it('numbers the updates of a day that had more than one, from the first run', () => {
    const numbers = updateNumbers([entry('2026-12-01', '1000'), entry('2026-12-01', '999'), entry('2026-11-30', '5')]);
    assert.deepEqual(numbers.get('2026-12-01-999'), { n: 1, of: 2 });
    assert.deepEqual(numbers.get('2026-12-01-1000'), { n: 2, of: 2 });
    assert.equal(numbers.has('2026-11-30-5'), false);
  });
});

describe('groupByMonth / shortDate', () => {
  it('groups consecutive entries of one month under its name', () => {
    const groups = groupByMonth([entry('2026-12-02', '2'), entry('2026-12-01', '1'), entry('2026-11-30', '1')]);
    assert.deepEqual(groups.map(g => [g.label, g.entries.length]), [['December 2026', 2], ['November 2026', 1]]);
    assert.deepEqual(groupByMonth([]), []);
  });

  it('writes a day without its year, whatever zone the build runs in', () => {
    assert.equal(shortDate('2026-12-02'), 'Dec 2');
    assert.equal(shortDate('2026-01-01'), 'Jan 1');
    assert.equal(shortDate('someday'), 'someday');
  });
});

describe('resolveBill', () => {
  const row: BillRow = { i: '119-HR-1', t: 'H.R. 1', n: 1, y: 'hr', h: 'One Big Beautiful Bill Act', cites: [], a: [], s: 'becameLaw', d: '2025-07-04', v: 5 };
  const index = new Map([[row.i, row]]);
  const pages = new Map([['119-HR-1', 'One Big Beautiful Bill Act'], ['119-S-9', 'A bill with no vote listed'], ['119-S-10', '']]);

  it('uses the finder row for a bill the finder holds', () => {
    assert.deepEqual(resolveBill('119-hr-1', index, pages), { kind: 'indexed', row });
  });

  it('links a bill that has a page but no finder row', () => {
    assert.deepEqual(resolveBill('119-S-9', index, pages, '/site/'), {
      kind: 'page', id: '119-S-9', identifier: 'S. 9', title: 'A bill with no vote listed', href: '/site/bills/119/s/9',
    });
    // An empty page title falls back to what the update carried, then to the number.
    assert.equal((resolveBill({ id: '119-S-10', title: 'Carried title' }, index, pages) as { title: string }).title, 'Carried title');
    assert.equal((resolveBill('119-S-10', index, pages) as { title: string }).title, 'S. 10');
  });

  it('names, without linking, a bill the site no longer has', () => {
    assert.deepEqual(resolveBill({ id: '119-HJRES-7', title: 'Gone' }, index, pages), {
      kind: 'gone', id: '119-HJRES-7', identifier: 'H.J. Res. 7', title: 'Gone',
    });
    assert.deepEqual(resolveBill('garbage', index, pages), { kind: 'gone', id: 'garbage', identifier: 'garbage', title: undefined });
  });
});

describe('resolveMember', () => {
  it('uses the finder row, or marks the id missing', () => {
    const member: MemberRow = { b: 'A000055', n: 'Robert B. Aderholt', s: 'AL', d: 4, p: 'R', c: 'house', v: 1 };
    assert.equal(resolveMember('A000055', new Map([[member.b, member]])), member);
    assert.deepEqual(resolveMember('Z000001', new Map()), { b: 'Z000001', missing: true });
  });
});
