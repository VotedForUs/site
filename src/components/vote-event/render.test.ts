import { describe, it } from 'node:test';
import { strict as assert } from 'node:assert';
import type { VoteListRow } from '../../utils/votesList.js';
import type { PanelEntry } from '../../utils/votesListView.js';
import { renderVoteEvent } from './render.js';
import { compareForView, groupOf, stateGroups, tally } from './model.js';
import { SCHEMA } from './microdata.js';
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

  it('is the chamber’s VoteAction, with every member’s VoteAction in its result list, once', () => {
    assert.equal(count(html, `itemtype="${SCHEMA.voteAction}"`), entries.length + 1);
    assert.equal(count(html, `itemprop="itemListElement" itemscope itemtype="${SCHEMA.voteAction}"`), entries.length);
    assert.match(html, /<div class="ve-roll" itemprop="result" itemscope itemtype="https:\/\/schema.org\/ItemList"><meta itemprop="numberOfItems" content="5">/);
    assert.doesNotMatch(html, /europa\.eu|schema\.org\/Event/);
    for (const e of entries) assert.equal(count(html, `<meta itemprop="identifier" content="${e.b}">`), 1, e.b);
  });

  it('keeps each member to microdata and three short data hooks: no class, id or per-view attribute', () => {
    const members = [...html.matchAll(/<li itemprop="itemListElement"[^>]*>/g)].map((m) => m[0]);
    assert.equal(members.length, entries.length);
    for (const li of members) {
      assert.match(li, /^<li itemprop="itemListElement" itemscope itemtype="https:\/\/schema\.org\/VoteAction" itemref="ve-119-h-1-40-ref" data-p="[A-Z]" data-s="[A-Z]{2}" data-cast="[A-Za-z ]+">$/);
    }
    assert.doesNotMatch(html, /http:\/\/data\.europa\.eu[^"]*consists_of|data-label|data-cast-col|data-party-col|data-b=|data-last=/);
  });

  it('gives every member their own party: no itemref ever names an item', () => {
    assert.equal(count(html, `itemprop="affiliation"`), entries.length);
    assert.match(html, /<span hidden itemprop="affiliation" itemscope itemtype="https:\/\/schema.org\/Organization"><meta itemprop="name" content="Republican"><\/span>/);
    // Parsers take an element as one item: shared by itemref, it reaches the
    // first member only. Every itemref must name plain values.
    const refs = new Set([...html.matchAll(/itemref="([^"]+)"/g)].flatMap((m) => m[1].split(' ')));
    assert.deepEqual([...refs].sort(), ['ve-119-h-1-40-job', 've-119-h-1-40-ref']);
    for (const ref of refs) {
      const start = html.indexOf(`id="${ref}"`);
      const block = html.slice(html.lastIndexOf('<', start), html.indexOf('</div>', start));
      assert.doesNotMatch(block, /itemscope/, ref);
    }
    assert.equal(count(html, 'itemprop="jobTitle"'), 1);
    assert.match(html, /<div hidden id="ve-119-h-1-40-job"><meta itemprop="jobTitle" content="U.S. Representative"><\/div>/);
  });

  it('gives each member exactly one link, so one Tab stop', () => {
    const members = html.split('<li itemprop="itemListElement"').slice(1);
    assert.equal(members.length, entries.length);
    for (const m of members) assert.equal(count(m.split('</li>')[0], '<a '), 1);
  });

  it('writes the vote and the time once, and every member’s vote points at them', () => {
    assert.equal(count(html, 'id="ve-119-h-1-40-ref"'), 1);
    assert.equal(count(html, 'itemref="ve-119-h-1-40-ref"'), entries.length);
    assert.match(html, /<div hidden id="ve-119-h-1-40-ref"><link itemprop="object" href="https:\/\/votedfor.us\/votes\/119-h-1-40"><meta itemprop="startTime" content="2025-02-12T20:05:00Z"><\/div>/);
    // A member's object is the chamber's vote itself, by its itemid; the vote
    // is the article, with every result inside it and nothing by itemref.
    assert.match(html, /^<article class="vote-event" id="ve-119-h-1-40" aria-labelledby="ve-119-h-1-40-name" itemscope itemtype="https:\/\/schema.org\/VoteAction" itemid="https:\/\/votedfor.us\/votes\/119-h-1-40">/);
    assert.match(html, /<\/article><div hidden id="ve-119-h-1-40-ref">/);
  });

  it('says who voted, on what, when, and that it is done', () => {
    assert.match(html, /<span itemprop="agent" itemscope itemtype="https:\/\/schema.org\/GovernmentOrganization"><span itemprop="name">House<\/span><\/span>/);
    assert.match(html, /<time itemprop="startTime" datetime="2025-02-12T20:05:00Z">/);
    assert.match(html, /<p class="ve-about" itemprop="object" itemscope itemtype="https:\/\/schema.org\/Legislation" itemid="https:\/\/votedfor.us\/bills\/119-hr-26">/);
    assert.match(html, /<link itemprop="actionStatus" href="https:\/\/schema.org\/CompletedActionStatus">/);
  });

  it('gives the outcome and each count as a result', () => {
    assert.match(html, /itemprop="result" itemscope itemtype="https:\/\/schema.org\/Thing"><span itemprop="name">Passed<\/span>/);
    const counts = [...html.matchAll(/itemprop="result" itemscope itemtype="https:\/\/schema.org\/PropertyValue"><dt itemprop="name">([^<]+)<\/dt><dd><data itemprop="value" value="(\d+)">\d+<\/data><meta itemprop="propertyID" content="([^"]+)">/g)]
      .map((m) => [m[1], m[2], m[3]]);
    assert.deepEqual(counts, [['Yea', '3', 'Yea'], ['Nay', '2', 'Nay'], ['Present', '0', 'Present'], ['Not voting', '0', 'Not Voting']]);
  });

  it('names each member’s seat as where they work', () => {
    assert.match(html, /<span hidden itemprop="workLocation" itemscope itemtype="https:\/\/schema.org\/AdministrativeArea"><meta itemprop="name" content="AL-4"><\/span>/);
  });

  it('groups members by state A–Z, each by district', () => {
    const states = [...html.matchAll(/<li data-s="([A-Z]+)"><h4>/g)].map((m) => m[1]);
    assert.deepEqual(states, ['AL', 'NY', 'OK', 'TX']);
    // By the name shown, not the code: Alabama, Alaska, Arizona, Arkansas.
    const named = renderVoteEvent({ row: row(), entries: ['AR', 'AZ', 'AK', 'AL'].map((st, i) =>
      ({ b: `X00000${i}`, last: `M${i}`, full: `M ${i}`, p: 'R', s: st, d: 1, cast: 'Yea' })) });
    assert.deepEqual([...named.matchAll(/<li data-s="([A-Z]+)"><h4>([^<]+) /g)].map((m) => m[2]), ['Alabama', 'Alaska', 'Arizona', 'Arkansas']);
    const start = html.indexOf('<li data-s="NY">');
    const ny = html.slice(start, html.indexOf('</ol>', start));
    assert.ok(ny.indexOf('G000599') < ny.indexOf('R000579'), 'NY-10 before NY-18');
    assert.match(html, /<h4>New York <span>Nay 2<\/span><\/h4>/);
  });

  it('names an at-large seat by its state alone', () => {
    const vt = renderVoteEvent({ row: row(), entries: [{ b: 'B001318', last: 'Balint', full: 'Becca Balint', p: 'D', s: 'VT', d: 0, cast: 'Nay' }] });
    assert.match(vt, />Balint <span>D-VT<\/span><\/a>/);
    assert.match(vt, /itemprop="workLocation"[^>]*><meta itemprop="name" content="VT at large">/);
  });

  it('renders no view: the radios start on the one asked for, the HTML stays by state', () => {
    const cast = renderVoteEvent({ row: row(), entries, bill, view: 'cast' });
    assert.match(cast, /value="cast" checked/);
    assert.equal(cast.replace(' checked', ''), html.replace(' checked', '').replace(/https:\/\/votedfor\.us/g, ''));
  });

  it('offers three views, and no filters: state and "my members" belong to the page', () => {
    assert.deepEqual([...html.matchAll(/type="radio" name="[^"]+" value="([a-z]+)"/g)].map((m) => m[1]), ['state', 'cast', 'party']);
    assert.doesNotMatch(html, /<select|type="checkbox"/);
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
    assert.equal(count(voice, SCHEMA.voteAction), 1);
    assert.doesNotMatch(voice, /ItemList/);
    assert.doesNotMatch(voice, /ve-controls/);
  });

  it('renders a full House roll with every member once', () => {
    const house = renderVoteEvent({ ...houseVote, base: '/' });
    assert.equal(count(house, `itemprop="itemListElement" itemscope itemtype="${SCHEMA.voteAction}"`), houseVote.entries.length);
    const senate = renderVoteEvent({ ...senateVote, base: '/' });
    assert.equal(count(senate, `itemprop="itemListElement" itemscope itemtype="${SCHEMA.voteAction}"`), senateVote.entries.length);
    assert.match(senate, /content="U.S. Senator"/);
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
  for (const [name, vt] of cases) {
    it(`passes the site’s own rules: ${name}`, () => {
      const html = renderVoteEvent({ ...vt, base: '/', origin: 'https://votedfor.us' });
      const items = readMicrodata(`<!doctype html><body>${html}</body>`, 'https://votedfor.us/votes/');
      assert.deepEqual(siteProblems(items), []);
      // One top-level item: the chamber's vote. Everything else is inside it.
      assert.equal(items.length, 1);
      const [vote] = items;
      assert.deepEqual(vote.types, ['https://schema.org/VoteAction']);
      const results = (vote.properties.result ?? []).filter((r) => typeof r !== 'string');
      const typed = (t: string) => results.filter((r) => r.types.includes(`https://schema.org/${t}`));
      assert.equal(typed('PropertyValue').length, vt.row.y ? 4 : new Set(vt.entries.map((e) => e.cast)).size);
      const lists = typed('ItemList');
      assert.equal(lists.length, vt.entries.length ? 1 : 0);
      const members = lists.flatMap((l) => (l.properties.itemListElement ?? []).filter((m) => typeof m !== 'string'));
      assert.equal(members.length, vt.entries.length);
      assert.deepEqual(lists.map((l) => l.properties.numberOfItems), vt.entries.length ? [[String(vt.entries.length)]] : []);
      // Each member's object is the chamber's vote, which the reader hands back for its itemid.
      for (const m of members) {
        const [on] = m.properties.object ?? [];
        assert.equal(typeof on === 'string' ? on : on.id, `https://votedfor.us/votes/${vt.row.i}`);
      }
    });
  }
});
