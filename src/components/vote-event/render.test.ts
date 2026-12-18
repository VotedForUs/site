import { describe, it } from 'node:test';
import { strict as assert } from 'node:assert';
import type { VoteListRow } from '../../utils/votesList.js';
import type { PanelEntry } from '../../utils/votesListView.js';
import { renderVoteEvent } from './render.js';
import { compareForView, groupOf, stateGroups, tally } from './model.js';
import { ELI, SCHEMA } from './microdata.js';
import { houseVote, senateVote, consentVote, voiceVote } from '../votes/fixtures/index.js';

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
    assert.equal(count(html, `itemprop="${ELI.consistsOf}"`), entries.length);
    for (const e of entries) assert.equal(count(html, `data-b="${e.b}"`), 1, e.b);
  });

  it('gives each member exactly one link, so one Tab stop', () => {
    const members = html.split('<li class="ve-member"').slice(1);
    assert.equal(members.length, entries.length);
    for (const m of members) assert.equal(count(m.split('</li>')[0], '<a '), 1);
  });

  it('writes the bill and the time once, and every member points at them', () => {
    assert.equal(count(html, 'id="ve-119-h-1-40-object"'), 1);
    assert.equal(count(html, 'id="ve-119-h-1-40-when"'), 1);
    assert.equal(count(html, 'itemref="ve-119-h-1-40-object ve-119-h-1-40-when"'), entries.length);
    assert.match(html, /<header class="ve-head" itemscope [^>]*itemref="ve-119-h-1-40-tally ve-119-h-1-40-roll"/);
    assert.match(html, /<link id="ve-119-h-1-40-object" itemprop="object" href="https:\/\/votedfor.us\/bills\/119-hr-26">/);
  });

  it('carries the official counts as ELI-DL properties', () => {
    assert.match(html, new RegExp(`itemprop="${ELI.favor}" value="3"`));
    assert.match(html, new RegExp(`itemprop="${ELI.against}" value="2"`));
  });

  it('groups members by state A–Z, each by district', () => {
    const states = [...html.matchAll(/<li class="ve-state" data-s="([A-Z]+)"/g)].map((m) => m[1]);
    assert.deepEqual(states, ['AL', 'NY', 'OK', 'TX']);
    const start = html.indexOf('<li class="ve-state" data-s="NY"');
    const ny = html.slice(start, html.indexOf('</ol>', start));
    assert.ok(ny.indexOf('G000599') < ny.indexOf('R000579'), 'NY-10 before NY-18');
    assert.match(html, /New York <span class="ve-count">Nay 2<\/span>/);
  });

  it('names an at-large seat by its state alone', () => {
    const vt = renderVoteEvent({ row: row(), entries: [{ b: 'B001318', last: 'Balint', full: 'Becca Balint', p: 'D', s: 'VT', d: 0, cast: 'Nay' }] });
    assert.match(vt, /<span class="ve-ps">D-VT<\/span>/);
    assert.match(vt, /content="Representative, VT at large"/);
  });

  it('numbers grid columns by the casts and parties on this vote only', () => {
    assert.match(html, /--ve-cast-cols:2;--ve-party-cols:2/);
    assert.match(html, /data-b="R000579"[^>]*data-cast-col="2" data-party-col="1"/);
    assert.match(html, /data-b="X000001"[^>]*data-cast-col="1" data-party-col="2"/);
  });

  it('renders no view: the radios start on the one asked for, the HTML stays by state', () => {
    const cast = renderVoteEvent({ row: row(), entries, bill, view: 'cast' });
    assert.match(cast, /value="cast" checked/);
    assert.equal(cast.replace(' checked', ''), html.replace(' checked', '').replace(/https:\/\/votedfor\.us/g, ''));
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
    assert.deepEqual(ids('seats'), ids('party'));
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
