/**
 * The finder index, built from real `vfu votes-sync` output
 * (`scripts/fixtures/votes`, see its README).
 */
import { describe, it } from 'node:test';
import { strict as assert } from 'node:assert';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { LegislatorFile, RollCallVoteFile } from '@votedforus/votes/types';
import { readVotesData } from '../src/utils/votesData.js';
import { DISPLAY_CAST_CONSENT_YEA } from '../src/utils/memberCastsForDisplay.js';
import {
  DRILLDOWN_BUDGET_GZIP_BYTES,
  FinderIndexError,
  INDEX_BUDGET_GZIP_BYTES,
  buildIndexes,
  formatFinderReport,
  knownAs,
  measure,
  toBillRow,
  toMemberRow,
  toVoteIndex,
  writeFinderIndex,
  type MemberCasts,
  type VoteRow,
} from './build-finder-index.js';

const FIXTURES = path.resolve(path.dirname(fileURLToPath(import.meta.url)), 'fixtures', 'votes');
const data = readVotesData(FIXTURES);
const senate = data.voteById.get('119-s-2-251') as RollCallVoteFile;
const aLegislator = (pred: (l: LegislatorFile) => boolean) => [...data.legislators.values()].find(pred)!;

describe('toBillRow', () => {
  const row = toBillRow(data, data.bills.get('119-sjres-197')!);

  it('reads id, type and number off the bill file', () => {
    assert.equal(row.i, '119-sjres-197');
    assert.equal(row.y, 'sjres');
    assert.equal(row.n, 197);
    assert.equal(row.t, 'S.J. Res. 197');
  });

  it('carries the status, a date-only action date and its vote count', () => {
    const bill = data.bills.get('119-sjres-197')!;
    assert.equal(row.s, bill.status);
    assert.match(row.d, /^\d{4}-\d{2}-\d{2}$/);
    assert.equal(row.v, 1);
  });

  it('has an empty alias array when no one has authored one', () => {
    assert.deepEqual(row.a, []);
  });

  it('throws rather than emitting a row it cannot date', () => {
    const bill = data.bills.get('119-sjres-197')!;
    assert.throws(
      () => toBillRow(data, { ...bill, latestAction: undefined, timeline: [], introducedDate: undefined }),
      FinderIndexError,
    );
  });
});

describe('toMemberRow', () => {
  it('builds a representative row with a district', () => {
    const rep = aLegislator(l => l.chamber === 'house' && typeof l.district === 'number');
    const row = toMemberRow(rep, 2, false)!;
    assert.equal(row.b, rep.bioguide);
    assert.equal(row.n, rep.displayName);
    assert.equal(row.c, 'house');
    assert.equal(row.d, rep.district);
    assert.equal(row.v, 2);
    assert.equal(row.i, undefined);
  });

  it('builds a senator row with no district, marking a held portrait', () => {
    const sen = aLegislator(l => l.chamber === 'senate');
    const row = toMemberRow(sen, 1, true)!;
    assert.equal(row.c, 'senate');
    assert.equal(row.d, undefined);
    assert.equal(row.i, 1);
  });

  it('flags a member who is not seated, and leaves a seated one unflagged', () => {
    const leg = aLegislator(() => true);
    assert.equal(toMemberRow({ ...leg, current: false }, 1, false)?.f, 1);
    assert.equal(toMemberRow({ ...leg, current: true }, 1, false)?.f, undefined);
  });

  it('leaves out a member who has never cast a vote', () => {
    assert.equal(toMemberRow(aLegislator(() => true), 0, false), null);
  });

  it('throws on a state that is not a two-letter code', () => {
    assert.throws(() => toMemberRow({ ...aLegislator(() => true), state: 'Alabama' }, 1, false), FinderIndexError);
  });
});

describe('knownAs', () => {
  it('carries a name the member uses when the display name does not have it', () => {
    assert.equal(knownAs({ displayName: 'Charles E. Schumer', knownAs: ['Chuck'] }), 'chuck');
  });

  it('is empty when the display name already says it', () => {
    assert.equal(knownAs({ displayName: 'Charles E. Schumer', knownAs: ['Charles'] }), '');
  });

  it('drops initials — "J." would match every J', () => {
    assert.equal(knownAs({ displayName: 'Mike Johnson', knownAs: ['J.'] }), '');
  });
});

describe('toVoteIndex', () => {
  const { votes, casts } = toVoteIndex(data);
  const byId = new Map(votes.map(v => [v.i, v]));

  it('lists every vote on a bill oldest first, with what it is but no per-member data', () => {
    assert.deepEqual(votes.map(v => v.i), ['119-s-20251008-s254-uc', '119-h-2-123', '119-s-2-251']);
    const row = byId.get('119-s-2-251') as VoteRow;
    assert.deepEqual(
      { b: row.b, c: row.c, r: row.r, q: row.q, s: row.s },
      { b: '119-sjres-197', c: 'senate', r: 251, q: senate.question, s: senate.outcome },
    );
    assert.ok(row.x, 'the bill action it was taken at');
  });

  it('drops the roll number on a consent vote and records the kind', () => {
    const row = byId.get('119-s-20251008-s254-uc') as VoteRow;
    assert.equal(row.r, undefined);
    assert.equal(row.k, 'unanimous-consent');
  });

  it('records each cast as a position in that same vote list', () => {
    const index = votes.findIndex(v => v.i === '119-s-2-251');
    const nay = senate.positions.Nay[0];
    assert.ok((casts.get(nay) as MemberCasts).some(([i, cast]) => i === index && cast === 'Nay'));
  });

  it('shows a consent vote as Yea for every voting member seated that day', () => {
    const index = votes.findIndex(v => v.i === '119-s-20251008-s254-uc');
    const onIt = [...casts.values()].filter(list => list.some(([i]) => i === index));
    assert.equal(onIt.length, 100);
    assert.ok(onIt.every(list => list.find(([i]) => i === index)?.[1] === DISPLAY_CAST_CONSENT_YEA));
  });

  it('titles a vote with no roll call by its action, and does not repeat it under the title', () => {
    const row = votes.find(v => v.i === '119-s-20251008-s254-uc')!;
    assert.match(row.q, /^Passed Senate with an amendment by Unanimous Consent\./);
    assert.equal(row.x, undefined);
  });
});

describe('buildIndexes', () => {
  const { bills, members } = buildIndexes(data, new Set());

  it('orders bills newest action first', () => {
    assert.deepEqual(bills.map(b => b.d), [...bills.map(b => b.d)].sort().reverse());
    assert.equal(bills.length, 3);
  });

  it('lists everyone with a cast, by surname', () => {
    const withCasts = new Set(toVoteIndex(data).casts.keys());
    assert.equal(members.length, withCasts.size);
    const sortNames = members.map(m => data.legislators.get(m.b)!.sortName);
    assert.deepEqual(sortNames, [...sortNames].sort((a, b) => a.localeCompare(b)));
  });

  it('marks a portrait only for a member whose file is held', () => {
    const held = members[0].b;
    const marked = buildIndexes(data, new Set([held])).members;
    assert.deepEqual(marked.filter(m => m.i).map(m => m.b), [held]);
  });
});

describe('index size', () => {
  it('measures files gzipped, which is what the reader downloads', () => {
    const { per, gzip } = measure({ 'a.json': '[]', 'b.json': '[1,2,3]' });
    assert.equal(per.length, 2);
    assert.equal(gzip, per[0].gzip + per[1].gzip);
  });
});

describe('writeFinderIndex', () => {
  const withOutDir = (fn: (outDir: string) => void) => {
    const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'finder-index-'));
    try {
      fn(outDir);
    } finally {
      fs.rmSync(outDir, { recursive: true, force: true });
    }
  };

  it('writes the two index files, the vote index, and a casts file per member', () => withOutDir((outDir) => {
    const report = writeFinderIndex({ data, outDir, held: new Set() });
    for (const name of ['members.json', 'bills.json', 'votes.json']) assert.ok(fs.existsSync(path.join(outDir, name)), name);
    assert.equal(fs.readdirSync(path.join(outDir, 'members')).length, report.members);
    assert.equal(report.votes, 3);
  }));

  it('clears casts files left by an earlier run', () => withOutDir((outDir) => {
    fs.mkdirSync(path.join(outDir, 'members'), { recursive: true });
    fs.writeFileSync(path.join(outDir, 'members', 'X000000.json'), '[]');
    writeFinderIndex({ data, outDir, held: new Set() });
    assert.ok(!fs.existsSync(path.join(outDir, 'members', 'X000000.json')));
  }));

  it('fails the build when the index or one record outgrows its budget', () => withOutDir((outDir) => {
    assert.throws(() => writeFinderIndex({ data, outDir, held: new Set(), indexBudget: 10 }), /over the/);
    assert.throws(() => writeFinderIndex({ data, outDir, held: new Set(), drilldownBudget: 10 }), /over the/);
  }));

  it('prints one line per file and one per budget', () => withOutDir((outDir) => {
    const text = formatFinderReport(writeFinderIndex({ data, outDir, held: new Set() }));
    assert.match(text, /members\.json/);
    assert.match(text, new RegExp(`budget ${(INDEX_BUDGET_GZIP_BYTES / 1024).toFixed(1)} KB`));
    assert.match(text, new RegExp(`budget ${(DRILLDOWN_BUDGET_GZIP_BYTES / 1024).toFixed(1)} KB`));
  }));
});
