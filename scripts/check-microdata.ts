/**
 * @file check-microdata.ts
 * @description Checks the microdata on built pages: one vote, one bill and one
 * member from `dist/`, or whichever pages are named.
 *
 * ```bash
 * npm run build:smoke                    # something to check
 * npm run test:microdata                 # offline (downloads schema.org's vocabulary once)
 * npm run microdata:remote               # the same pages, by validator.schema.org
 * npm run test:microdata -- dist/votes/119-s-1-3/index.html
 * npm run test:microdata -- http://localhost:4321/votes/119-s-1-3
 * ```
 *
 * Exits 1 when a page has errors, 2 when the check itself could not run.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkPage, loadVocabulary, type PageReport } from './microdata/check.js';
import { checkPageRemotely } from './microdata/remote.js';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SITE = 'https://votedfor.us';

/** What an identity's directory is called, so lists and share stubs are never picked. */
const PAGE_KINDS = [
  { dir: 'votes', id: /^\d+-[hs]-\d+-\d+$/ },
  { dir: 'bills', id: /^\d+-[a-z]+-\d+$/ },
  { dir: 'members', id: /^[A-Z]\d{6}$/ },
];

/**
 * One built page of each kind: the first by name, so runs are comparable.
 *
 * @param distDir - The build
 * @returns Paths to their HTML files
 */
export function samplePages(distDir: string): string[] {
  return PAGE_KINDS.map(({ dir, id }) => {
    const parent = path.join(distDir, dir);
    const names = fs.existsSync(parent) ? fs.readdirSync(parent).filter((n) => id.test(n)).sort() : [];
    const file = names.map((n) => path.join(parent, n, 'index.html')).find((f) => fs.existsSync(f));
    if (!file) throw new Error(`No page under ${parent}. Build first: npm run build:smoke`);
    return file;
  });
}

/** The address a built file is served at; relative links in it resolve against this. */
export function pageUrl(file: string, distDir: string): string {
  const rel = path.relative(distDir, path.resolve(file)).split(path.sep).join('/');
  return rel.startsWith('..') ? `${SITE}/` : `${SITE}/${rel.replace(/index\.html$/, '')}`;
}

async function readPage(page: string, distDir: string): Promise<{ html: string; url: string }> {
  if (!/^https?:\/\//.test(page)) return { html: fs.readFileSync(page, 'utf8'), url: pageUrl(page, distDir) };
  const res = await fetch(page);
  if (!res.ok) throw new Error(`${page}: ${res.status}`);
  return { html: await res.text(), url: page };
}

/** A page's result, for the terminal. */
export function formatReport(page: string, { types, problems }: PageReport): string {
  const found = Object.entries(types).map(([type, n]) => `${n} ${type}`).join(', ');
  const failed = problems.some((p) => p.severity === 'error');
  return [
    `${failed ? '✗' : found ? '✓' : '–'} ${page}: ${found || 'no microdata'}`,
    ...problems.map((p) => `    ${p.severity}: ${p.message}${p.count > 1 ? ` (×${p.count})` : ''}`),
  ].join('\n');
}

/**
 * Check pages and print what was found.
 *
 * @param pages - Files or URLs; none means {@link samplePages}
 * @param options.remote - Ask validator.schema.org instead of checking here
 * @returns Whether every page passed
 */
export async function checkMicrodata(
  pages: string[],
  options: { remote?: boolean; distDir?: string; cacheDir?: string; log?: (line: string) => void } = {},
): Promise<boolean> {
  const distDir = options.distDir ?? path.join(REPO_ROOT, 'dist');
  const log = options.log ?? console.log;
  const targets = pages.length ? pages : samplePages(distDir);
  const vocabulary = options.remote ? null : await loadVocabulary(options.cacheDir ?? path.join(REPO_ROOT, '.cache'));
  let passed = true;
  for (const page of targets) {
    const { html, url } = await readPage(page, distDir);
    const report = options.remote ? await checkPageRemotely(html) : await checkPage(html, url, vocabulary);
    // A vote's page is nothing without its votes; a bill or member page may have no microdata yet.
    if (/\/votes\/[^/]+\/?$/.test(new URL(url).pathname) && !report.types.VoteAction) {
      report.problems.push({ severity: 'error', message: 'A vote page has no VoteAction', count: 1 });
    }
    if (report.problems.some((p) => p.severity === 'error')) passed = false;
    log(formatReport(path.isAbsolute(page) ? path.relative(process.cwd(), page) : page, report));
  }
  return passed;
}

if (process.argv[1] && import.meta.url === `file://${process.argv[1]}`) {
  const args = process.argv.slice(2);
  try {
    const passed = await checkMicrodata(args.filter((a) => a !== '--remote'), { remote: args.includes('--remote') });
    process.exitCode = passed ? 0 : 1;
  } catch (err: unknown) {
    console.error(err instanceof Error ? err.message : err);
    process.exitCode = 2;
  }
}
