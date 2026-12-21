import { describe, it } from 'node:test';
import { strict as assert } from 'node:assert';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { readMicrodata, toJsonLd, type MicrodataItem } from './microdata/read.js';
import { checkPage, siteProblems, type PageReport } from './microdata/check.js';
import { RemoteFormatError, parseRemoteReply } from './microdata/remote.js';
import { checkMicrodata, formatReport, pageUrl, samplePages } from './check-microdata.js';

const URL_ = 'https://votedfor.us/votes/119-h-1-1/';

/** The part of schema.org's vocabulary these pages use, so no test needs the network. */
const cls = (id: string, parent?: string) => ({
  '@id': `schema:${id}`, '@type': 'rdfs:Class', 'rdfs:label': id,
  ...(parent && { 'rdfs:subClassOf': { '@id': `schema:${parent}` } }),
});
const prop = (id: string, ...on: string[]) => ({
  '@id': `schema:${id}`, '@type': 'rdf:Property', 'rdfs:label': id,
  'schema:domainIncludes': on.map((o) => ({ '@id': `schema:${o}` })),
});
const VOCABULARY = { '@graph': [
  cls('Thing'), cls('Action', 'Thing'), cls('AssessAction', 'Action'), cls('ChooseAction', 'AssessAction'),
  cls('VoteAction', 'ChooseAction'), cls('Person', 'Thing'), cls('Event', 'Thing'), cls('Organization', 'Thing'),
  prop('name', 'Thing'), prop('identifier', 'Thing'), prop('url', 'Thing'), prop('agent', 'Action'),
  prop('object', 'Action'), prop('startTime', 'Action'), prop('actionStatus', 'Action'),
  prop('actionOption', 'ChooseAction'), prop('affiliation', 'Person'), prop('startDate', 'Event'),
] };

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

const messages = (r: PageReport) => r.problems.map((p) => p.message);
const check = (html: string) => checkPage(html, URL_, VOCABULARY);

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
    assert.deepEqual(items, [{ types: [], id: 'https://x.test/#1', properties: { url: ['https://x.test/a'] } }]);
  });
});

describe('toJsonLd', () => {
  it('drops other vocabularies and shortens schema.org names', () => {
    const [event] = readMicrodata(vote(''), URL_);
    assert.deepEqual(toJsonLd(event), {
      '@context': 'https://schema.org', '@type': 'Event', '@id': 'https://votedfor.us/votes/119-h-1-1',
      name: 'On Passage', startDate: '2025-01-03', url: 'https://votedfor.us/votes/119-h-1-1',
    });
  });

  it('writes a loop between items as an address', () => {
    const a: MicrodataItem = { types: ['https://schema.org/Event'], id: 'x:a', properties: {} };
    const b: MicrodataItem = { types: ['https://schema.org/Person', 'https://schema.org/Thing'], properties: { url: [a, 'https://x.test/'] } };
    a.properties.organizer = [b];
    const node = toJsonLd(a) as { organizer: { url: unknown[]; '@type': string[] } };
    assert.deepEqual(node.organizer.url, [{ '@id': 'x:a' }, 'https://x.test/']);
    assert.deepEqual(node.organizer['@type'], ['Person', 'Thing']);
  });
});

describe('checkPage', () => {
  it('passes a well-formed vote', async () => {
    assert.deepEqual(await check(vote(member('A000001') + member('A000002'))), { types: { Event: 1, VoteAction: 2 }, problems: [] });
  });

  // One mistake each, all of them ones validator.schema.org reports.
  const mistakes: Array<[string, string, RegExp]> = [
    ['a type that does not exist', vote(member('A1')).replace('org/Person', 'org/Persn'), /Persn/],
    ['a property that does not exist', vote(member('A1', '<b itemprop="actionOption">Yea</b><b itemprop="actionChoice">Yea</b>')), /actionChoice/],
    ['a property on the wrong type', vote(member('A1', undefined, '<b itemprop="actionOption">Yea</b>')), /"actionOption" for type "Person"/],
    ['the wrong kind of value', vote(member('A1')).replace('itemprop="affiliation"', 'itemprop="startTime"'), /Organization.*startTime/],
    ['a status that is not one of the list', vote(member('A1', '<b itemprop="actionOption">Yea</b><meta itemprop="actionStatus" content="CompletedAction">')), /CompletedAction/],
  ];
  for (const [name, html, expected] of mistakes) {
    it(`catches ${name}`, async () => {
      const { problems } = await check(html);
      assert.ok(problems.some((p) => p.severity === 'error' && expected.test(p.message)), JSON.stringify(problems));
    });
  }

  it('says a repeated mistake once, with its count', async () => {
    const { problems } = await check(vote(member('A1', '') + member('A2', '')));
    assert.deepEqual(problems, [{ severity: 'error', message: "A VoteAction does not give the member's position (actionOption)", count: 2 }]);
  });
});

describe('siteProblems', () => {
  const problemsIn = (html: string) => siteProblems(readMicrodata(html, URL_));

  it('wants a member, a position and a subject', () => {
    assert.equal(problemsIn('<p itemscope itemtype="https://schema.org/VoteAction"></p>').length, 3);
  });

  it('reports empty values, items with no type, and a member counted twice', () => {
    assert.deepEqual(problemsIn('<p itemscope><b itemprop="name"></b></p>'), ['An item has no itemtype', 'item with no type.name is empty']);
    assert.deepEqual(problemsIn(vote(member('A1') + member('A1'))), ['More than one VoteAction for A1 on https://votedfor.us/votes/119-h-1-1']);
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
      const cacheDir = path.join(root, 'cache');
      fs.mkdirSync(cacheDir);
      fs.writeFileSync(path.join(cacheDir, 'schemaorg-30.0.jsonld'), JSON.stringify(VOCABULARY));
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
      const options = { distDir, cacheDir, log: (l: string) => lines.push(l) };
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
