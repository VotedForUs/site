/**
 * Share stubs: what a link preview reads for one member's cast, built from
 * real `vfu votes-sync` output (`scripts/fixtures/votes`).
 */
import { describe, it } from 'node:test';
import { strict as assert } from 'node:assert';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { RollCallVoteFile } from '@votedforus/votes/types';
import { castsOf, readVotesData } from '../src/utils/votesData.js';
import {
  STUB_MARKER,
  buildShareStubs,
  escapeHtml,
  renderStub,
  stubsFor,
  writeStubs,
  type ShareStub,
} from './build-share-stubs.js';

const FIXTURES = path.resolve(path.dirname(fileURLToPath(import.meta.url)), 'fixtures', 'votes');
const data = readVotesData(FIXTURES);
const origin = 'https://votedfor.us';
const senate = data.voteById.get('119-s-2-251') as RollCallVoteFile;
const none = () => false;

describe('stubsFor', () => {
  const all = [...stubsFor(data, { origin, hasImage: none })];

  it('yields one stub per cast that has a legislator file', () => {
    const expected = data.votes.reduce((n, v) => n + castsOf(data, v).filter(([id]) => data.legislators.has(id)).length, 0);
    assert.equal(all.length, expected);
  });

  it('says who voted how, and on what', () => {
    const nay = senate.positions.Nay[0];
    const stub = all.find(s => s.voteId === senate.id && s.bioguideId === nay)!;
    const leg = data.legislators.get(nay)!;
    assert.match(stub.title, new RegExp(`^Sen\\. ${leg.displayName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} `));
    assert.match(stub.title, /Nay$/);
    assert.match(stub.description, new RegExp(`^${senate.question.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} · .* \\(S\\.J\\. Res\\. 197\\)$`));
  });

  it('names the kind on a consent vote', () => {
    const stub = all.find(s => s.voteId === '119-s-20251008-s254-uc')!;
    assert.match(stub.title, /Unanimous Consent/);
    assert.doesNotMatch(stub.title, /noRecordedObjection/);
  });

  it('uses the cast’s own card where one exists, the site image otherwise', () => {
    const nay = senate.positions.Nay[0];
    const stubs = [...stubsFor(data, { origin, hasImage: (v, b) => v === senate.id && b === nay })];
    const own = stubs.find(s => s.voteId === senate.id && s.bioguideId === nay)!;
    assert.equal(own.ownImage, true);
    assert.equal(own.image, `${origin}/social-cards/${senate.id}/${nay}.png`);
    const other = stubs.find(s => s.voteId === senate.id && s.bioguideId !== nay)!;
    assert.equal(other.image, `${origin}/social-card-default.png`);
  });

  it('points every cast at the image host once one is configured', () => {
    const [stub] = stubsFor(data, { origin, hasImage: () => true, imageBase: 'https://cards.example' });
    assert.ok(stub.image.startsWith('https://cards.example/social-cards/'));
  });

  it('is limited to the sample bills when a list is given', () => {
    const stubs = [...stubsFor(data, { origin, hasImage: none, bills: new Set(['119-sjres-197']) })];
    assert.ok(stubs.length > 0);
    assert.ok(stubs.every(s => s.voteId === senate.id));
  });

  it('puts this site’s images under its deployment base', () => {
    const [stub] = stubsFor(data, { origin, base: '/site/', hasImage: () => true });
    assert.ok(stub.image.startsWith(`${origin}/site/social-cards/`));
  });
});

describe('renderStub', () => {
  const stub: ShareStub = {
    voteId: '119-s-1-3',
    bioguideId: 'A000382',
    title: 'Sen. Angela D. Alsobrooks voted Nay',
    description: 'On "Passage" <of> H.R. 1 & more',
    image: 'https://votedfor.us/social-cards/119-s-1-3/A000382.png',
    ownImage: true,
  };
  const html = renderStub(stub, { origin, base: '/' });

  it('carries the tags a link preview reads', () => {
    assert.match(html, /<meta property="og:title" content="Sen\. Angela D\. Alsobrooks voted Nay">/);
    assert.match(html, /<meta property="og:image" content="https:\/\/votedfor\.us\/social-cards\/119-s-1-3\/A000382\.png">/);
    assert.match(html, /<meta property="og:url" content="https:\/\/votedfor\.us\/votes\/119-s-1-3\/A000382">/);
    assert.match(html, /<link rel="canonical" href="https:\/\/votedfor\.us\/votes\/119-s-1-3\/A000382">/);
    assert.match(html, /summary_large_image/);
  });

  it('hands the reader to the roll with the card open', () => {
    assert.match(html, /http-equiv="refresh" content="0; url=\/votes\/119-s-1-3\?member=A000382"/);
    assert.match(html, /location\.replace\("\/votes\/119-s-1-3\?member=A000382"\)/);
  });

  it('escapes what it interpolates', () => {
    assert.match(html, /On &quot;Passage&quot; &lt;of&gt; H\.R\. 1 &amp; more/);
    assert.equal(escapeHtml(`<a b="c" d='e'>&`), '&lt;a b=&quot;c&quot; d=&#39;e&#39;&gt;&amp;');
  });

  it('stays small — there may be hundreds of thousands of these', () => {
    assert.ok(Buffer.byteLength(html) < 1500, `${Buffer.byteLength(html)} bytes`);
  });

  it('carries a deployment base into the hand-off and into its own URL', () => {
    const based = renderStub(stub, { origin, base: '/site/' });
    assert.match(based, /url=\/site\/votes\/119-s-1-3\?member=A000382/);
    assert.match(based, /rel="canonical" href="https:\/\/votedfor\.us\/site\/votes\/119-s-1-3\/A000382"/);
  });
});

describe('writeStubs', () => {
  const stub: ShareStub = {
    voteId: '119-s-1-3', bioguideId: 'A000382', title: 't', description: 'd', image: 'https://votedfor.us/x.png', ownImage: false,
  };
  const file = (dir: string) => path.join(dir, 'votes/119-s-1-3/A000382/index.html');

  it('writes each stub where its share URL points', () => {
    const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'stubs-'));
    const result = writeStubs([stub], { outDir, origin, base: '/' });
    assert.equal(result.count, 1);
    assert.ok(fs.readFileSync(file(outDir), 'utf8').includes(STUB_MARKER));
    fs.rmSync(outDir, { recursive: true });
  });

  it('replaces an earlier stub', () => {
    const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'stubs-'));
    writeStubs([stub], { outDir, origin, base: '/' });
    writeStubs([{ ...stub, title: 'second' }], { outDir, origin, base: '/' });
    assert.match(fs.readFileSync(file(outDir), 'utf8'), /<title>second<\/title>/);
    fs.rmSync(outDir, { recursive: true });
  });

  it('refuses to replace a page that is not a stub', () => {
    const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'stubs-'));
    fs.mkdirSync(path.dirname(file(outDir)), { recursive: true });
    fs.writeFileSync(file(outDir), '<!doctype html><title>A real page</title>');
    assert.throws(() => writeStubs([stub], { outDir, origin, base: '/' }), /not a share stub/);
    fs.rmSync(outDir, { recursive: true });
  });
});

describe('buildShareStubs', () => {
  const build = (outDir: string, over: Partial<Parameters<typeof buildShareStubs>[0]> = {}) => buildShareStubs({
    outDir,
    data,
    publicDir: path.join(outDir, 'no-public'),
    origin,
    base: '/',
    all: false,
    sampleBills: ['119-sjres-197'],
    imageBase: null,
    ...over,
  });

  it('refuses to run without a finished build to write into', () => {
    assert.throws(() => build('/nonexistent-dist'), /does not exist/);
  });

  it('writes a stub for every cast on the sample bills, and every cast under `all`', () => {
    const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'stubs-'));
    try {
      const sample = build(outDir);
      assert.equal(sample.count, 100);
      assert.equal(sample.withImage, 0);
      const everything = build(outDir, { all: true });
      assert.ok(everything.count > sample.count);
    } finally {
      fs.rmSync(outDir, { recursive: true, force: true });
    }
  });
});
