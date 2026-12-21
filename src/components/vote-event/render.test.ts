import { describe, it } from 'node:test';
import { strict as assert } from 'node:assert';
import type { VoteListRow } from '../../utils/votesList.js';
import type { PanelEntry } from '../../utils/votesListView.js';
import { renderVoteEvent } from './render.js';
import { compareForView, groupOf, stateGroups, tally } from './model.js';
import { ELI, SCHEMA } from './microdata.js';
import { houseVote, senateVote, consentVote, voiceVote } from '../votes/fixtures/index.js';
import { readMicrodata } from '../../../scripts/microdata/read.js';
import { siteProblems } from '../../../scripts/microdata/check.js';

const row = (over: Partial<VoteListRow> = {}): VoteListRow => ({
  i: '119-h-1-40', b: '119-hr-26', c: 'house', r: 40, q: 'On Passage', s: 'passed', d: '2025-02-12',
  t: '2025-02-12T20:05:00Z', y: [3, 2, 0, 0], p: [['D', 0, 2], ['R', 3, 0]], w: 0, ...over,
});

const entries: PanelEntry[] = [
  { b: 'X000001', last: 'Xavier', full: 'X Xavier', p: 'R', s: 'TX', d: 1, cast: 'Yea' },
  { b: 'C000001', last: 'Cole', full: 'Tom Cole', p: 'R', s: 'OK', d: 4, cast: 'Yea' },
  { b: 'A000055', last: 'Aderholt', full: 'Robert <B.> Aderholt', p: 'R', s: 'AL', d: 4, cast: 'Yea' },
  { b: 'R000579', last: 'Ryan', full: 'Patrick Ryan', p: 'D', s: 'NY', d: 18, cast: 'Nay' },
  { b: 'G000599', last: 'Goldman', full: 'Daniel Goldman', p: 'D', s: 'NY', d: 10, cast: 'Nay' },
];

const bill = {
  i: '119-hr-26', t: 'H.R. 26', n: 26, y: 'hr', h: 'Rules <Relief> Act', cites: [], a: [], s: 'passed-house', d: '2025-02-12', v: 1,
};

const count = (html: string, needle: string | RegExp) =>
  (html.match(typeof needle === 'string' ? new RegExp(needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g') : needle) ?? []).length;

describe('renderVoteEvent', () => {
  const html = renderVoteEvent({ row: row(), entries, bill, base: '/', origin: 'https://votedfor.us' });

  it('is one Event with every member’s vote in it, once', () => {
    assert.equal(count(html, `itemtype="${SCHEMA.event}"`), 1);
    assert.equal(count(html, `itemtype="${SCHEMA.voteAction}"`), entries.length);
    for (const e of entries) assert.equal(count(html, `<meta itemprop="identifier" content="${e.b}">`), 1, e.b);
  });

  it('keeps each member to microdata and three short data hooks: no class, id or per-view attribute', () => {
    const members = [...html.matchAll(/<li itemscope[^>]*>/g)].map((m) => m[0]);
    assert.equal(members.length, entries.length);
    for (const li of members) {
      assert.match(li, /^<li itemscope itemtype="https:\/\/schema\.org\/VoteAction" itemref="ve-119-h-1-40-ref" data-p="[A-Z]" data-s="[A-Z]{2}" data-cast="[A-Za-z ]+">$/);
    }
    assert.doesNotMatch(html, /http:\/\/data\.europa\.eu[^"]*consists_of|data-label|data-cast-col|data-party-col|data-b=|data-last=/);
  });

  it('writes each party once, and every member names theirs', () => {
    assert.equal(count(html, `itemprop="affiliation"`), 2);
    assert.match(html, /<span id="ve-119-h-1-40-party-R" itemprop="affiliation" itemscope itemtype="https:\/\/schema.org\/Organization"><meta itemprop="name" content="Republican"><\/span>/);
    assert.equal(count(html, `itemtype="${SCHEMA.person}" itemref="ve-119-h-1-40-party-R"`), 3);
    assert.equal(count(html, `itemtype="${SCHEMA.person}" itemref="ve-119-h-1-40-party-D"`), 2);
  });

  it('gives each member exactly one link, so one Tab stop', () => {
    const members = html.split('<li itemscope').slice(1);
    assert.equal(members.length, entries.length);
    for (const m of members) assert.equal(count(m.split('</li>')[0], '<a '), 1);
  });

  it('writes the vote and the time once, and every member’s vote points at them', () => {
    assert.equal(count(html, 'id="ve-119-h-1-40-ref"'), 1);
    assert.equal(count(html, 'itemref="ve-119-h-1-40-ref"'), entries.length);
    assert.match(html, /<div hidden id="ve-119-h-1-40-ref"><link itemprop="object" href="https:\/\/votedfor.us\/votes\/119-h-1-40"><meta itemprop="startTime" content="2025-02-12T20:05:00Z"><\/div>/);
    // The object is the Event itself, by its itemid.
    assert.match(html, /<header class="ve-head" itemscope itemtype="https:\/\/schema.org\/Event" itemid="https:\/\/votedfor.us\/votes\/119-h-1-40" itemref="ve-119-h-1-40-tally">/);
  });

  it('carries the official counts as ELI-DL properties', () => {
    assert.match(html, new RegExp(`itemprop="${ELI.favor}" value="3"`));
    assert.match(html, new RegExp(`itemprop="${ELI.against}" value="2"`));
  });

  it('groups members by state A–Z, each by district', () => {
    const states = [...html.matchAll(/<li data-s="([A-Z]+)"><h4>/g)].map((m) => m[1]);
    assert.deepEqual(states, ['AL', 'NY', 'OK', 'TX']);
    // By the name shown, not the code: Alabama, Alaska, Arizona, Arkansas.
    const named = renderVoteEvent({ row: row(), entries: ['AR', 'AZ', 'AK', 'AL'].map((st, i) =>
      ({ b: `X00000${i}`, last: `M${i}`, full: `M ${i}`, p: 'R', s: st, d: 1, cast: 'Yea' })) });
    assert.deepEqual([...named.matchAll(/<li data-s="([A-Z]+)"><h4>([^<]+) /g)].map((m) => m[2]), ['Alabama', 'Alaska', 'Arizona', 'Arkansas']);
    assert.deepEqual([...named.matchAll(/<option value="([A-Z]+)">/g)].map((m) => m[1]), ['AL', 'AK', 'AZ', 'AR']);
    const start = html.indexOf('<li data-s="NY">');
    const ny = html.slice(start, html.indexOf('</ol>', start));
    assert.ok(ny.indexOf('G000599') < ny.indexOf('R000579'), 'NY-10 before NY-18');
    assert.match(html, /<h4>New York <span>Nay 2<\/span><\/h4>/);
  });

  it('names an at-large seat by its state alone', () => {
    const vt = renderVoteEvent({ row: row(), entries: [{ b: 'B001318', last: 'Balint', full: 'Becca Balint', p: 'D', s: 'VT', d: 0, cast: 'Nay' }] });
    assert.match(vt, />Balint <span>D-VT<\/span><\/a>/);
    assert.match(vt, /content="Representative, VT at large"/);
  });

  it('renders no view: the radios start on the one asked for, the HTML stays by state', () => {
    const cast = renderVoteEvent({ row: row(), entries, bill, view: 'cast' });
    assert.match(cast, /value="cast" checked/);
    assert.equal(cast.replace(' checked', ''), html.replace(' checked', '').replace(/https:\/\/votedfor\.us/g, ''));
  });

  it('offers three views: by state, by vote, by party', () => {
    assert.deepEqual([...html.matchAll(/type="radio" name="[^"]+" value="([a-z]+)"/g)].map((m) => m[1]), ['state', 'cast', 'party']);
  });

  it('escapes every value', () => {
    assert.match(html, /Rules &lt;Relief&gt; Act/);
    assert.match(html, /Robert &lt;B.&gt; Aderholt/);
    assert.doesNotMatch(html, /<Relief>|<B\.>/);
  });

  it('names the kind of vote on every Yea by consent', () => {
    const consent = renderVoteEvent({ ...consentVote, base: '/' });
    assert.match(consent, /listed as a Yea by unanimous consent\./);
    assert.equal(count(consent, 'itemprop="description" content="Yea by unanimous consent"'), consentVote.entries.length);
  });

  it('says there is no record when a vote has no members', () => {
    const voice = renderVoteEvent({ ...voiceVote, base: '/' });
    assert.match(voice, /No member-by-member record is kept for unanimous consent\./);
    assert.equal(count(voice, SCHEMA.voteAction), 0);
    assert.doesNotMatch(voice, /ve-controls/);
  });

  it('renders a full House roll with every member once', () => {
    const house = renderVoteEvent({ ...houseVote, base: '/' });
    assert.equal(count(house, `itemtype="${SCHEMA.voteAction}"`), houseVote.entries.length);
    const senate = renderVoteEvent({ ...senateVote, base: '/' });
    assert.equal(count(senate, `itemtype="${SCHEMA.voteAction}"`), senateVote.entries.length);
  });
});

describe('view orders', () => {
  const ids = (view: Parameters<typeof compareForView>[0]) => [...entries].sort(compareForView(view)).map((e) => e.b);

  it('by state is the HTML’s order', () => {
    assert.deepEqual(ids('state'), stateGroups(entries).flatMap((g) => g.members.map((m) => m.b)));
  });

  it('by vote: Yea, Nay, Present, Not voting; then D, R, I; then surname', () => {
    assert.deepEqual(ids('cast'), ['A000055', 'C000001', 'X000001', 'G000599', 'R000579']);
  });

  it('by party: D, R, I, never by size; then cast; then surname', () => {
    assert.deepEqual(ids('party'), ['G000599', 'R000579', 'A000055', 'C000001', 'X000001']);
  });

  it('names the group each member starts', () => {
    assert.equal(groupOf('cast', entries[3]), 'Nay');
    assert.equal(groupOf('party', entries[3]), 'D');
  });

  it('takes the official tally on a roll call, and counts members otherwise', () => {
    assert.deepEqual(tally(row(), entries).map((c) => c.n), [3, 2, 0, 0]);
    assert.deepEqual(tally(row({ y: undefined }), entries), [{ cast: 'Yea', n: 3 }, { cast: 'Nay', n: 2 }]);
  });
});

describe('microdata, read the way npm run test:microdata reads it', () => {
  const cases = [['a House roll call', houseVote], ['a Senate roll call', senateVote],
    ['unanimous consent', consentVote], ['no member record', voiceVote]] as const;
  for (const [name, vote] of cases) {
    it(`passes the site’s own rules: ${name}`, () => {
      const html = renderVoteEvent({ ...vote, base: '/', origin: 'https://votedfor.us' });
      const items = readMicrodata(`<!doctype html><body>${html}</body>`, 'https://votedfor.us/votes/');
      assert.deepEqual(siteProblems(items), []);
      const of = (type: string) => items.filter((i) => i.types.includes(`https://schema.org/${type}`));
      assert.equal(of('Event').length, 1);
      assert.equal(of('VoteAction').length, vote.entries.length);
      // The reader hands back the Event itself for the object's itemid.
      const [event] = of('Event');
      for (const action of of('VoteAction')) assert.deepEqual(action.properties.object, [event]);
    });
  }
});
