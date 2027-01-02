import { describe, it } from 'node:test';
import { strict as assert } from 'node:assert';
import type { VoteListRow } from '../../utils/votesList.js';
import type { PanelEntry } from '../../utils/votesListView.js';
import {
  PANEL_LAYOUTS, esc, renderByCast, renderByParty, renderByState, renderDayHeading, renderPanel, renderSeats, renderVoteRow,
} from './render.js';

const row = (over: Partial<VoteListRow> = {}): VoteListRow => ({
  i: '119-h-1-40', b: '119-hr-26', c: 'house', r: 40, q: 'On Passage', s: 'passed', d: '2025-02-12',
  t: '2025-02-12T20:05:00Z', y: [218, 212, 0, 3], p: [['R', 216, 2], ['D', 2, 210]], w: 0, ...over,
});

const entries: PanelEntry[] = [
  { b: 'A000055', last: 'Aderholt', full: 'Robert B. Aderholt', p: 'R', s: 'AL', d: 4, cast: 'Yea' },
  { b: 'C000001', last: 'Cole', full: 'Tom Cole', p: 'R', s: 'OK', d: 4, cast: 'Yea' },
  { b: 'X000001', last: 'Xavier', full: 'X Xavier', p: 'R', s: 'TX', d: 1, cast: 'Nay' },
  { b: 'R000579', last: 'Ryan', full: 'Patrick Ryan', p: 'D', s: 'NY', d: 18, cast: 'Nay' },
];

const bill = {
  i: '119-hr-26', t: 'H.R. 26', n: 26, y: 'hr', h: 'Rules <Relief> Act', cites: [], a: [], s: 'passed-house', d: '2025-02-12', v: 1,
};

describe('esc', () => {
  it('escapes markup and quotes', () => {
    assert.equal(esc(`<a href="x">'&'</a>`), '&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;');
    assert.equal(esc(undefined), '');
  });
});

describe('renderVoteRow', () => {
  it('links to the vote page and says chamber, time, question, result, tally, split, bill and roll', () => {
    const html = renderVoteRow(row(), bill, '/');
    assert.match(html, /href="\/votes\/119-h-1-40"/);
    assert.match(html, /data-chamber="house">House</);
    assert.match(html, /3:05 PM/);
    assert.match(html, /On Passage <span class="vote-result" data-result="passed">Passed</);
    assert.match(html, />218–212</);
    assert.match(html, />R 216–2 · D 2–210</);
    assert.match(html, />H\.R\. 26</);
    assert.match(html, /Rules &lt;Relief&gt; Act/);
    assert.match(html, />Roll 40</);
    assert.ok(!html.includes('final-tag'));
  });

  it('leads with the bill, then the question', () => {
    const html = renderVoteRow(row(), bill, '/');
    assert.ok(html.indexOf('vote-bill-title') < html.indexOf('vote-question'));
  });

  it('marks a final chamber vote', () => {
    const html = renderVoteRow(row({ c: 'senate', f: 1 }), bill);
    assert.match(html, /data-final/);
    assert.match(html, /Final Senate vote/);
  });

  it('shows a voice vote by kind, without a tally, and the bill id when the title is unknown', () => {
    const html = renderVoteRow(row({ k: 'voice', y: undefined, p: undefined, r: undefined, t: undefined }), undefined);
    assert.match(html, /Voice vote/);
    assert.ok(!html.includes('vote-tally'));
    assert.ok(!html.includes('Roll '));
    assert.match(html, /<span class="row-id">119-hr-26<\/span>/);
  });
});

describe('renderDayHeading', () => {
  it('names the day and counts its votes', () => {
    assert.match(renderDayHeading('2026-12-02', 1), /Wednesday, December 2, 2026.*1 vote</);
    assert.match(renderDayHeading('2026-12-02', 3), /3 votes</);
  });
});

describe('panel treatments', () => {
  const model = { row: row(), entries, mine: { members: [] }, layout: 'cast' as const, base: '/' };

  it('by vote: a column per cast with counts', () => {
    const html = renderByCast(model);
    assert.match(html, /data-cast="Yea"><h4>.*Yea<\/span> <span class="count">2</);
    assert.match(html, /Ryan <span class="member-ps">D-NY</);
    // A name opens the member's own page with this vote's card.
    assert.match(html, /href="\/members\/R000579\?bill=119-hr-26&amp;vote=119-h-1-40"/);
  });

  it('by party: each party D, R, I with its members by cast, and nothing else', () => {
    const html = renderByParty(model);
    assert.match(html, /<h4>Republicans <span class="count">Yea 2 · Nay 1</);
    assert.ok(html.indexOf('Democrats') < html.indexOf('Republicans'));
    assert.ok(!/against|majority/i.test(html));
  });

  it('by state: a line per delegation with cast badges', () => {
    const html = renderByState(model);
    assert.match(html, /data-state="AL"><h4>AL<\/h4>/);
    assert.match(html, /class="cast-badge" data-cast="Nay" title="Nay">N</);
  });

  it('seats: a labelled button per member', () => {
    const html = renderSeats(model);
    assert.equal(html.match(/class="seat"/g)?.length, 4);
    assert.match(html, /aria-label="Patrick Ryan, D-NY: Nay"/);
  });
});

describe('renderPanel', () => {
  it('renders every layout with links, layout and state chips', () => {
    for (const layout of PANEL_LAYOUTS) {
      const html = renderPanel({ row: row(), entries, mine: { members: [] }, layout });
      assert.match(html, new RegExp(`data-layout-current="${layout}"`));
      assert.match(html, />Full vote page</);
      assert.match(html, />Bill page</);
      assert.match(html, new RegExp(`data-layout="${layout}" aria-pressed="true"`));
      assert.match(html, /data-state-chip="NY"/);
    }
  });

  it('puts the reader\'s members first and offers to save a chosen state', () => {
    const html = renderPanel({ row: row(), entries, mine: { members: ['A000055'] }, state: 'NY', layout: 'cast' });
    const mine = html.slice(html.indexOf('data-mine'), html.indexOf('panel-body'));
    assert.match(mine, /data-member="A000055"/);
    assert.match(mine, /aria-pressed="true"/);
    assert.match(html, /Save NY as my state/);
    // The state chip narrows the roll to New York.
    const body = html.slice(html.indexOf('panel-body'));
    assert.ok(body.includes('R000579'));
    assert.ok(!body.includes('A000055'));
  });

  it('offers to forget the saved state when it is the one shown', () => {
    const html = renderPanel({ row: row(), entries, mine: { state: 'NY', members: [] }, state: 'NY', layout: 'cast' });
    assert.match(html, /Forget my state \(NY\)/);
    assert.match(html, /Your members · NY/);
  });

  it('says when none of the reader\'s members were on the vote, or how to add some', () => {
    assert.match(renderPanel({ row: row(), entries, mine: { state: 'CA', members: [] }, layout: 'cast' }), /None of your members/);
    assert.match(renderPanel({ row: row(), entries, mine: { members: [] }, layout: 'cast' }), /Pin a member/);
  });

  it('lists a unanimous-consent vote\'s senators, linked to each one\'s vote, with the kind named above and on every badge', () => {
    const yeas = entries.map(e => ({ ...e, cast: 'Yea' }));
    const html = renderPanel({ row: row({ k: 'unanimous-consent', c: 'senate' }), entries: yeas, mine: { members: [] }, layout: 'cast' });
    assert.match(html, /Passed by unanimous consent\. No member-by-member record is kept for unanimous consent, but any senator could have demanded a recorded vote and none did, so each senator seated that day is listed as a Yea by unanimous consent\./);
    for (const e of yeas) assert.ok(html.includes(`data-member="${e.b}"`), `${e.b} is listed`);
    assert.match(html, /<a href="[^"]*\/members\/[^"]+"/, 'each member links to their vote');
    assert.match(html, /title="Yea by unanimous consent"/);
    assert.ok(html.includes('panel-states'), 'state chips, as on a roll call');
    assert.match(renderPanel({ row: row({ k: 'unanimous-consent', c: 'senate' }), entries: yeas, mine: { members: [] }, layout: 'state' }), /class="cast-badge" data-cast="Yea" title="Yea by unanimous consent"/, 'on each member\'s badge too');
    const voice = renderPanel({ row: row({ k: 'voice', c: 'house' }), entries: yeas, mine: { members: [] }, layout: 'cast' });
    assert.match(voice, /any member could have demanded a recorded vote and none did, so each member seated that day is listed as a Yea by voice vote\./);
    assert.match(voice, /title="Yea by voice vote"/);
    const roll = renderPanel({ row: row(), entries, mine: { members: [] }, layout: 'cast' });
    assert.ok(!roll.includes('panel-consent'), 'a roll call has no consent note');
  });

  it('says a voice vote has no roll when there is no member list', () => {
    const html = renderPanel({ row: row({ k: 'voice' }), entries: [], mine: { members: [] }, layout: 'cast' });
    assert.match(html, /Passed by a voice vote\. No member-by-member record is kept for a voice vote\./);
    assert.ok(!html.includes('panel-states'));
    const uc = renderPanel({ row: row({ k: 'unanimous-consent', s: undefined }), entries: [], mine: { members: [] }, layout: 'cast' });
    assert.match(uc, /No member-by-member record is kept for unanimous consent\./);
  });
});
