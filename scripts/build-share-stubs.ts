/**
 * @file build-share-stubs.ts
 * @description Writes the share stubs: one small HTML file per member×vote
 * cast, at `dist/votes/{voteId}/{bioguide}/index.html`.
 *
 * One member's cast on one vote is not a page — the card opens in place over
 * the roll. But a link preview is built by a crawler that reads the HTML at
 * the shared URL and runs no JavaScript, so a cast that should have a preview
 * needs a file with the tags in it. A stub is that file and nothing else: the
 * Open Graph tags, a canonical link, and a hand-off to the roll with the card
 * open (`?member=`). About 1 KB, against the 217 KB page it replaces.
 *
 * Astro does not render these. There are about 350,000 casts; a template
 * string per cast is seconds of work where a route was two hours.
 *
 * Which casts get one is `src/shareConfig.ts`: every cast on the sample bills
 * by default, every cast there is under `SHARE_STUBS=all`.
 *
 * ```bash
 * npm run share:stubs                  # the sample bills, into dist/
 * SHARE_STUBS=all npm run share:stubs  # every cast
 * ```
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getBestBillTitle } from '../src/utils/billTitle.js';
import { formatLegislationIdentifier } from '../src/utils/billLegislationFormat.js';
import { getEditorialVoteAction } from '../src/utils/editorial.js';
import { buildLegislatorVoteDisplay } from '../src/utils/legislatorVoteDisplay.js';
import { memberCastsForDisplay } from '../src/utils/memberCastsForDisplay.js';
import { stateNameFromCode } from '../src/utils/stateNames.js';
import { memberTitle } from '../src/utils/voteRollRows.js';
import { partyName } from '../src/utils/partyName.js';
import { loadVotesData, rosterFor, type VotesData } from '../src/utils/votesData.js';
import { voteCardPath, voteSharePath } from '../src/utils/voteLinks.js';
import { withBaseUrl } from '../src/utils/withBaseUrl.js';
import {
  DEFAULT_CARD_PATH,
  SHARE_SAMPLE_BILLS,
  SHARE_STUBS_ALL,
  SOCIAL_CARDS_BASE,
  cardImagePath,
} from '../src/shareConfig.js';
import { seoConfig } from '../utils/seoConfig.js';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** Everything one stub says. */
export type ShareStub = {
  voteId: string;
  bioguideId: string;
  /** "Sen. Angela D. Alsobrooks voted Nay" */
  title: string;
  /** "On the Motion to Proceed H.R. 1 · One Big Beautiful Bill Act (H.R. 1)" */
  description: string;
  /** Absolute URL of the preview image. */
  image: string;
  /** True when `image` is this cast's own card rather than the site default. */
  ownImage: boolean;
};

/** Marks a file as a stub, so a rebuild may replace it but never a real page. */
export const STUB_MARKER = '<meta name="generator" content="vfu-share-stub">';

const ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

/** Escape text for an HTML attribute or text node. */
export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (c) => ESCAPES[c]);
}

/**
 * The stub document.
 *
 * The hand-off is both a meta refresh and a script: the script is immediate
 * and keeps the stub out of history, the refresh covers a reader with
 * scripting off, and the link covers a client that honours neither.
 *
 * @param stub - What the preview says
 * @param options.origin - Site origin for absolute URLs
 * @param options.base - Deployment base, for the hand-off and the stub's own URL
 * @returns A complete HTML document
 */
export function renderStub(stub: ShareStub, options: { origin: string; base: string }): string {
  const origin = options.origin.replace(/\/$/, '');
  const shareUrl = `${origin}${voteSharePath(stub.voteId, stub.bioguideId, options.base)}`;
  const target = voteCardPath(stub.voteId, stub.bioguideId, options.base);
  const t = escapeHtml(stub.title);
  const d = escapeHtml(stub.description);
  // Both a cast's own card and the site default are 1200×630.
  const size = '<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">';
  return [
    `<!doctype html><html lang="en"><head><meta charset="utf-8">${STUB_MARKER}`,
    `<title>${t}</title>`,
    `<meta name="description" content="${d}">`,
    `<link rel="canonical" href="${escapeHtml(shareUrl)}">`,
    '<meta property="og:type" content="website">',
    `<meta property="og:site_name" content="${escapeHtml(seoConfig.siteName)}">`,
    `<meta property="og:url" content="${escapeHtml(shareUrl)}">`,
    `<meta property="og:title" content="${t}">`,
    `<meta property="og:description" content="${d}">`,
    `<meta property="og:image" content="${escapeHtml(stub.image)}">${size}`,
    '<meta name="twitter:card" content="summary_large_image">',
    `<meta http-equiv="refresh" content="0; url=${escapeHtml(target)}">`,
    `<script>location.replace(${JSON.stringify(target).replace(/</g, '\\u003c')})</script>`,
    `</head><body><p><a href="${escapeHtml(target)}">${t}</a></p></body></html>`,
  ].join('');
}

export function* stubsFor(
  data: VotesData,
  options: {
    origin: string;
    base?: string;
    hasImage: (voteId: string, bioguideId: string) => boolean;
    imageBase?: string | null;
    bills?: ReadonlySet<string>;
  },
): Generator<ShareStub> {
  const origin = options.origin.replace(/\/$/, '');
  // Images on this site sit under its base; images on a host of their own do not.
  const imageBase = options.imageBase ?? `${origin}${withBaseUrl('/', options.base).replace(/\/$/, '')}`;
  const defaultImage = `${origin}${withBaseUrl(DEFAULT_CARD_PATH, options.base)}`;
  for (const vote of data.votes) {
    const billId = data.billOfVote.get(vote.id) as string;
    if (options.bills && !options.bills.has(billId)) continue;
    const bill = data.bills.get(billId);
    if (!bill) continue;
    const billTitle = getBestBillTitle(bill);
    const identifier = formatLegislationIdentifier(bill.type, String(bill.number));
    const question = getEditorialVoteAction(vote.id) ?? (vote.kind === 'roll-call' ? vote.question : vote.actionText);
    const roster = rosterFor(data, vote);
    for (const [bioguideId, cast] of Object.entries(memberCastsForDisplay(data, vote))) {
      const leg = data.legislators.get(bioguideId);
      if (!leg) continue; // a cast by someone with no legislator file has no card either
      const seat = roster.seatOn(bioguideId, vote.date);
      const state = seat?.state ?? leg.state;
      const display = buildLegislatorVoteDisplay({
        voteCast: cast,
        recordType: vote.kind,
        nameTitle: `${memberTitle(vote.chamber, seat)} ${leg.displayName}`,
        party: partyName(seat?.party ?? leg.party),
        stateName: stateNameFromCode(state),
        chamber: vote.chamber === 'senate' ? 'sen' : 'rep',
        state,
        district: seat?.district ?? leg.district,
      });
      const ownImage = options.hasImage(vote.id, bioguideId);
      yield {
        voteId: vote.id,
        bioguideId,
        title: `${display.displayName} ${display.voteVerb} ${display.actionLabel}`,
        description: `${question} · ${billTitle} (${identifier})`,
        image: ownImage ? `${imageBase}${cardImagePath(vote.id, bioguideId)}` : defaultImage,
        ownImage,
      };
    }
  }
}

/**
 * Write stubs under `outDir`. An earlier stub at the same path is replaced —
 * running the stub script twice over one build leaves them there — but any
 * other file there is a real page, and a stub must not silently take its place.
 *
 * @returns How many were written, and their total size
 */
export function writeStubs(
  stubs: Iterable<ShareStub>,
  options: { outDir: string; origin: string; base: string },
): { count: number; bytes: number } {
  let count = 0;
  let bytes = 0;
  const made = new Set<string>();
  for (const stub of stubs) {
    const dir = path.join(options.outDir, voteSharePath(stub.voteId, stub.bioguideId));
    const parent = path.dirname(dir);
    if (!made.has(parent)) {
      fs.mkdirSync(parent, { recursive: true });
      made.add(parent);
    }
    fs.mkdirSync(dir, { recursive: true });
    const html = renderStub(stub, options);
    writeStubFile(path.join(dir, 'index.html'), html);
    count += 1;
    bytes += Buffer.byteLength(html);
  }
  return { count, bytes };
}

/** Write one stub, replacing only a previous stub. */
function writeStubFile(file: string, html: string): void {
  try {
    fs.writeFileSync(file, html, { flag: 'wx' });
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'EEXIST') throw err;
    const head = fs.readFileSync(file, 'utf8').slice(0, 400);
    if (!head.includes(STUB_MARKER)) {
      throw new Error(
        `${file} already holds a page that is not a share stub — ` +
        'a stale build is in dist/; delete it and run npm run build',
      );
    }
    fs.writeFileSync(file, html);
  }
}

/** What one run of the stub build is told. */
export type ShareStubBuild = {
  /** A finished build to write into. */
  outDir: string;
  /** The vote data (`loadVotesData()`). */
  data: VotesData;
  /** `public/` — where locally drawn card images are looked for. */
  publicDir: string;
  /** Site origin for absolute URLs. */
  origin: string;
  /** Deployment base. */
  base: string;
  /** True to write a stub for every cast; otherwise only `sampleBills`. */
  all: boolean;
  /** Bill ids whose casts get a stub when `all` is false. */
  sampleBills: readonly string[];
  /** Absolute URL card images are served from, when not this site. */
  imageBase: string | null;
};

/**
 * Write the share stubs for one build.
 *
 * @param build - Where to read, where to write, and which casts
 * @returns How many stubs were written, how many have their own image, and the bytes
 * @throws When `outDir` does not exist: stubs go into a finished build
 */
export function buildShareStubs(build: ShareStubBuild): { count: number; bytes: number; withImage: number } {
  if (!fs.existsSync(build.outDir)) {
    throw new Error(`${build.outDir} does not exist — share stubs are written into a finished build`);
  }
  let withImage = 0;
  const stubs = stubsFor(build.data, {
    origin: build.origin,
    base: build.base,
    // Served from elsewhere, every cast has one; served from here, only the files we hold.
    hasImage: (voteId, bioguideId) => {
      const has = build.imageBase !== null
        || fs.existsSync(path.join(build.publicDir, cardImagePath(voteId, bioguideId)));
      if (has) withImage += 1;
      return has;
    },
    imageBase: build.imageBase,
    bills: build.all ? undefined : new Set(build.sampleBills),
  });
  const written = writeStubs(stubs, { outDir: build.outDir, origin: build.origin, base: build.base });
  return { ...written, withImage };
}

function main() {
  const started = Date.now();
  const { count, bytes, withImage } = buildShareStubs({
    outDir: path.join(REPO_ROOT, 'dist'),
    data: loadVotesData(),
    publicDir: path.join(REPO_ROOT, 'public'),
    origin: seoConfig.baseURL,
    base: process.env.BASE_URL ?? '/',
    all: SHARE_STUBS_ALL,
    sampleBills: SHARE_SAMPLE_BILLS,
    imageBase: SOCIAL_CARDS_BASE,
  });
  const seconds = ((Date.now() - started) / 1000).toFixed(1);
  console.log(
    `share stubs: ${count} written (${SHARE_STUBS_ALL ? 'every cast' : `${SHARE_SAMPLE_BILLS.length} sample bills`}), ` +
    `${withImage} with their own card image, ${(bytes / 1024 / 1024).toFixed(1)} MB, ${seconds}s`,
  );
}

if (process.argv[1] && import.meta.url === `file://${process.argv[1]}`) {
  try {
    main();
  } catch (err: unknown) {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  }
}
