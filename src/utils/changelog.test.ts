/**
 * The changelog, read from real `vfu votes-sync --summary` output
 * (`scripts/fixtures/votes/changelog`, written by the package's own
 * `summaryMarkdown`).
 */
import { describe, it } from 'node:test';
import { strict as assert } from 'node:assert';
import * as os from 'node:os';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  groupByMonth, orderEntries, readChangelog, shortDate, summaryLine, updateNumbers,
} from './changelog.js';

const DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../scripts/fixtures/votes/changelog');
const entries = readChangelog(DIR);
const byId = new Map(entries.map((e) => [e.id, e]));

describe('readChangelog', () => {
  it('reads every {date}-{runId}.md, newest first, and nothing else', () => {
    assert.deepEqual(entries.map((e) => e.id), ['2026-12-12-49000000001', '2026-12-12-48999325479', '2026-12-11-48900000000']);
  });

  it('reads the counts and the listed ids, linked or not, and none of the checks', () => {
    const { summary, date, runId } = byId.get('2026-12-12-48999325479')!;
    assert.equal(date, '2026-12-12');
    assert.equal(runId, '48999325479');
    assert.deepEqual(summary, {
      congresses: [119],
      addedCount: 4,
      correctedCount: 1,
      subjectsCount: 3,
      legislatorsCount: 2,
      added: ['119-h-2-123', '119-s-2-251', '119-s-20251008-s254-uc', '119-s-1-9999'],
      corrected: ['119-h-2-123'],
    });
  });

  it('keeps the full count when the list stops at 200', () => {
    const { summary } = byId.get('2026-12-12-49000000001')!;
    assert.equal(summary.addedCount, 203);
    assert.equal(summary.added.length, 200);
    assert.deepEqual(summary.corrected, []);
  });

  it('is empty when there is no changelog yet', () => {
    assert.deepEqual(readChangelog(path.join(os.tmpdir(), 'vfu-no-changelog')), []);
  });
});

describe('summaryLine', () => {
  it('says what changed, leaving out what did not', () => {
    assert.equal(summaryLine(byId.get('2026-12-12-48999325479')!.summary), '4 votes added · 1 corrected · 2 member files');
    assert.equal(summaryLine(byId.get('2026-12-12-49000000001')!.summary), '203 votes added');
    assert.equal(summaryLine(byId.get('2026-12-11-48900000000')!.summary), '5 member files');
    assert.equal(summaryLine({ ...byId.get('2026-12-11-48900000000')!.summary, legislatorsCount: 0 }), 'no vote changes');
  });
});

describe('orderEntries / updateNumbers', () => {
  it('compares run ids as numbers', () => {
    const order = orderEntries([{ date: '2026-12-12', runId: '9' }, { date: '2026-12-12', runId: '10' }]);
    assert.deepEqual(order.map((e) => e.runId), ['10', '9']);
  });

  it('numbers the updates of a day that had more than one, from the first run', () => {
    const numbers = updateNumbers(entries);
    assert.deepEqual(numbers.get('2026-12-12-48999325479'), { n: 1, of: 2 });
    assert.deepEqual(numbers.get('2026-12-12-49000000001'), { n: 2, of: 2 });
    assert.equal(numbers.has('2026-12-11-48900000000'), false);
  });
});

describe('groupByMonth / shortDate', () => {
  it('groups consecutive entries of one month under its name', () => {
    const groups = groupByMonth([...entries, { date: '2026-11-30' }]);
    assert.deepEqual(groups.map((g) => [g.label, g.entries.length]), [['December 2026', 3], ['November 2026', 1]]);
  });

  it('gives the short date for a row', () => {
    assert.equal(shortDate('2026-12-02'), 'Dec 2');
    assert.equal(shortDate('nope'), 'nope');
  });
});
