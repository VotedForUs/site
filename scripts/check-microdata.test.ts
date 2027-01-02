import { describe, it } from 'node:test';
import { strict as assert } from 'node:assert';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { readMicrodata, type MicrodataItem } from './microdata/read.js';
import { checkPage, siteProblems } from './microdata/check.js';
import { validateItems } from './microdata/validate.js';
import { buildVocabulary, formatVocabulary } from './build-schema-vocabulary.js';
import { RemoteFormatError, parseRemoteReply } from './microdata/remote.js';
import { checkMicrodata, formatReport, pageUrl, samplePages } from './check-microdata.js';

const URL_ = 'https://votedfor.us/votes/119-h-1-1/';

/** One vote written as the vote page prototype does: shared parts once, named by itemref. */
const vote = (members: string) => `<!doctype html><body>
  <header itemscope itemtype="https://schema.org/Event" itemid="https://votedfor.us/votes/119-h-1-1" itemref="tally">
    <h3 itemprop="name">On Passage</h3><time itemprop="startDate" datetime="2025-01-03">January 3</time>
    <a itemprop="url" href="/votes/119-h-1-1">Full vote page</a>
  </header>
  <data id="tally" itemprop="http://data.europa.eu/eli#favor" value="2">2</data>
  <div id="ref"><link itemprop="object" href="https://votedfor.us/votes/119-h-1-1"></div>
  <span id="D" itemprop="affiliation" itemscope itemtype="https://schema.org/Organization"><meta itemprop="name" content="Democrat"></span>
  ${members}</body>`;
const member = (id: string, cast = '<data itemprop="actionOption" value="Yea">yes</data>', person = '') =>
  `<li itemscope itemtype="https://schema.org/VoteAction" itemref="ref">
    <span itemprop="agent" itemscope itemtype="https://schema.org/Person" itemref="D"><meta itemprop="identifier" content="${id}"><b itemprop="name">Member ${id}</b>${person}</span>
    ${cast}</li>`;

describe('readMicrodata', () => {
  it('follows itemref, and gives an item in place of its itemid', () => {
    const [event, action] = readMicrodata(vote(member('A000001')), URL_);
    assert.deepEqual(event.properties['http://data.europa.eu/eli#favor'], ['2']);
    assert.equal(action.properties.object[0], event);
    const agent = action.properties.agent[0] as MicrodataItem;
    assert.deepEqual((agent.properties.affiliation[0] as MicrodataItem).properties.name, ['Democrat']);
  });

  it('reads each element’s value from where the standard says', () => {
    const [item] = readMicrodata(`<div itemscope>
      <time itemprop="a" datetime="2025-01-03">Jan 3</time><time itemprop="b">2025</time>
      <a itemprop="c" href="/x">text</a><img itemprop="d" src="p.jpg"><img itemprop="e">
      <data itemprop="f" value="Yea">yes</data><object itemprop="g" data="/o"></object>
      <span itemprop="h i"> some <b>text</b> </span></div>`, URL_);
    assert.deepEqual(item.properties, {
      a: ['2025-01-03'], b: ['2025'], c: ['https://votedfor.us/x'], d: [`${URL_}p.jpg`], e: [''],
      f: ['Yea'], g: ['https://votedfor.us/o'], h: ['some text'], i: ['some text'],
    });
  });

  it('ignores a template, resolves against <base>, and ends on an item that names itself', () => {
    const items = readMicrodata(`<base href="https://x.test/"><template><p itemscope></p></template>
      <div id="me" itemscope itemid="#1" itemref="me gone"><a itemprop="url" href="a"></a></div>`, URL_);
    assert.deepEqual(items, [{ types: [], position: 0, id: 'https://x.test/#1', properties: { url: ['https://x.test/a'] } }]);
  });
});

describe('validateItems', () => {
  const problemsIn = (html: string) => validateItems(readMicrodata(html, URL_)).map((p) => `${p.severity}: ${p.message}`);
  const thing = (type: string, inner: string) => `<p itemscope itemtype="https://schema.org/${type}">${inner}</p>`;

  it('finds nothing wrong with a well-formed vote', () => {
    assert.deepEqual(problemsIn(vote(member('A000001') + member('A000002'))), []);
  });

  // Each is one mistake, or none, on its own.
  const cases: Array<[string, string, string[]]> = [
    ['a type that does not exist', thing('Persn', ''), ['error: schema.org has no type Persn']],
    ['a type with no address', '<p itemscope itemtype="Person"></p>', ['error: itemtype is a full address: https://schema.org/Person, not Person']],
    ['no type', '<p itemscope></p>', ['error: An item has no itemtype']],
    ['a property that does not exist', thing('Person', '<b itemprop="nmae">x</b>'), ['error: schema.org has no property nmae']],
    ['a property on the wrong type', thing('Person', '<b itemprop="actionOption">Yea</b>'), ['error: Person has no property actionOption; it is on ChooseAction']],
    ['the wrong kind of item', thing('Event', '<i itemprop="organizer" itemscope itemtype="https://schema.org/Event"></i>'), ['error: organizer takes Organization or Person, not Event']],
    ['a value that is not in its list', thing('VoteAction', '<meta itemprop="actionStatus" content="CompletedAction">'),
      ['error: actionStatus is one of a list (ActionStatusType), and “CompletedAction” is not in it']],
    ['a list value by name', thing('VoteAction', '<meta itemprop="actionStatus" content="CompletedActionStatus">'), []],
    ['a list value by address', thing('VoteAction', '<link itemprop="actionStatus" href="https://schema.org/CompletedActionStatus">'), []],
    ['a date in words', thing('Event', '<time itemprop="startDate">April 17</time>'), ['error: startDate takes a date such as 2026-01-31, not “April 17”']],
    ['a date and time', thing('Event', '<time itemprop="startDate" datetime="2026-04-17T01:22:00-04:00">April 17</time>'), []],
    ['an address that is not one', thing('Person', '<b itemprop="sameAs">me</b>'), ['error: sameAs takes an address, not “me”']],
    ['an empty value', thing('Person', '<b itemprop="name"></b>'), ['error: Person.name is empty']],
    ['a replaced property', thing('VoteAction', '<b itemprop="option">Yea</b>'), ['warning: option is replaced by actionOption']],
    ['a property of either of two types', thing('Person https://schema.org/Organization', '<b itemprop="legalName">x</b><b itemprop="jobTitle">x</b>'), []],
    ['a Role in place of a value', thing('VoteAction', '<i itemprop="agent" itemscope itemtype="https://schema.org/Role"></i>'), []],
    ['another vocabulary', '<p itemscope itemtype="https://example.org/T"><b itemprop="zip">x</b></p>', []],
  ];
  for (const [name, html, expected] of cases) {
    it(`${expected.length ? 'reports' : 'accepts'} ${name}`, () => assert.deepEqual(problemsIn(html), expected));
  }

  it('says which item and property each problem is on, and ends on a loop', () => {
    const [outer] = readMicrodata('<p id="a" itemscope itemtype="https://schema.org/Person"><b itemprop="knows" itemscope itemtype="https://schema.org/Person" itemid="x:b"><link itemprop="knows" href="x:b"><i itemprop="name"></i></b></p>', URL_);
    const inner = outer.properties.knows[0] as MicrodataItem;
    inner.properties.knows = [outer];
    assert.deepEqual(validateItems([outer]), [{ severity: 'error', message: 'Person.name is empty', item: inner, property: 'name' }]);
    assert.equal(inner.position, 1);
  });
});

describe('checkPage', () => {
  it('says a repeated mistake once, with its count', () => {
    assert.deepEqual(checkPage(vote(member('A1', '') + member('A2', '')), URL_), {
      types: { Event: 1, VoteAction: 2 },
      problems: [{ severity: 'error', message: "A VoteAction does not give the member's position (actionOption)", count: 2 }],
    });
  });
});

describe('siteProblems', () => {
  const problemsIn = (html: string) => siteProblems(readMicrodata(html, URL_));

  it('wants only a subject from a chamber’s vote, whose members’ votes are its result', () => {
    const chamber = (inner: string) => problemsIn(
      `<div itemscope itemtype="https://schema.org/VoteAction"><span itemprop="agent" itemscope itemtype="https://schema.org/GovernmentOrganization"><span itemprop="name">House</span></span>${inner}</div>`);
    assert.deepEqual(chamber('<link itemprop="object" href="https://votedfor.us/bills/119-hr-1">'), []);
    assert.deepEqual(chamber(''), ["A chamber's VoteAction does not say what the vote was on (object)"]);
    assert.deepEqual(chamber('<p itemprop="object" itemscope itemtype="https://schema.org/Legislation"><span itemprop="legislationIdentifier">H.R. 1</span></p>'), []);
  });

  it('wants a member, a position and a subject', () => {
    assert.equal(problemsIn('<p itemscope itemtype="https://schema.org/VoteAction"></p>').length, 3);
  });

  it('reports a member counted twice', () => {
    assert.deepEqual(problemsIn(vote(member('A1') + member('A1'))), ['More than one VoteAction for A1 on https://votedfor.us/votes/119-h-1-1']);
  });
});

describe('buildVocabulary', () => {
  it('keeps schema.org’s terms without their prose, one to a line', () => {
    const ref = (id: string) => ({ '@id': id });
    const vocabulary = buildVocabulary('1.0', [
      { '@id': 'schema:old', '@type': 'rdf:Property', 'schema:domainIncludes': ref('schema:B'), 'schema:rangeIncludes': [ref('schema:Text'), ref('schema:B')], 'schema:supersededBy': ref('schema:new') },
      { '@id': 'schema:B', '@type': 'rdfs:Class', 'rdfs:subClassOf': [ref('schema:A'), ref('dct:X')] },
      { '@id': 'schema:Date', '@type': ['schema:DataType', 'rdfs:Class'] },
      { '@id': 'schema:Yes', '@type': 'schema:B' },
      { '@id': 'dct:X', '@type': 'rdfs:Class' },
    ]);
    assert.deepEqual(vocabulary, {
      version: '1.0',
      types: { B: { parents: ['A'] }, Date: { parents: [] } },
      properties: { old: { on: ['B'], range: ['B', 'Text'], supersededBy: 'new' } },
      members: { Yes: ['B'] },
    });
    const text = formatVocabulary(vocabulary);
    assert.deepEqual(JSON.parse(text), vocabulary);
    assert.match(text, /^    "B": \{"parents":\["A"\]\},$/m);
  });
});

describe('parseRemoteReply', () => {
  it('reads types, errors and warnings', () => {
    const error = (errorType: string, level: string) => ({ errorType, args: ['a', 'B'], ownerToSeverity: { SPORE: level } });
    const body = `)]}'\n${JSON.stringify({
      tripleGroups: [{ type: 'VoteAction', nodes: [{}, {}] }],
      errors: [error('INVALID_PREDICATE', 'ERROR'), error('INVALID_PREDICATE', 'ERROR'), error('UNKNOWN_FIELD', 'WARNING')],
    })}`;
    assert.deepEqual(parseRemoteReply(body), {
      types: { VoteAction: 2 },
      problems: [
        { severity: 'error', message: 'INVALID_PREDICATE: a, B', count: 2 },
        { severity: 'warning', message: 'UNKNOWN_FIELD: a, B', count: 1 },
      ],
    });
  });

  it('tells a changed reply apart from a bad page', () => {
    assert.throws(() => parseRemoteReply('<html>'), RemoteFormatError);
    assert.throws(() => parseRemoteReply('{}'), RemoteFormatError);
  });
});

describe('checkMicrodata', () => {
  it('checks one page of each kind, and fails a vote page with no votes', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'microdata-'));
    try {
      const distDir = path.join(root, 'dist');
      assert.throws(() => samplePages(distDir), /build:smoke/);
      const write = (rel: string, html: string) => {
        fs.mkdirSync(path.join(distDir, rel), { recursive: true });
        fs.writeFileSync(path.join(distDir, rel, 'index.html'), html);
      };
      write('votes/119-h-1-1', vote(member('A1')));
      write('bills/119', '');
      write('bills/119-hr-1', '');
      write('members/house', '');
      write('members/A000001', '');
      const file = path.join(distDir, 'votes/119-h-1-1/index.html');
      assert.equal(samplePages(distDir)[0], file);
      assert.equal(pageUrl(file, distDir), URL_);

      const lines: string[] = [];
      const options = { distDir, log: (l: string) => lines.push(l) };
      assert.equal(await checkMicrodata([], options), true, lines.join('\n'));
      assert.match(lines[0], /^✓ .*1 Event, 1 VoteAction$/);
      assert.match(lines[1], /^– .*no microdata$/);

      write('votes/119-h-1-1', '');
      assert.equal(await checkMicrodata([file], options), false);
      assert.match(lines.at(-1)!, /^✗[^]*A vote page has no VoteAction/);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it('prints a count beside a repeated problem', () => {
    assert.equal(
      formatReport('p', { types: {}, problems: [{ severity: 'error', message: 'm', count: 3 }] }),
      '✗ p: no microdata\n    error: m (×3)',
    );
  });
});
