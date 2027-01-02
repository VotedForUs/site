/**
 * @file copy-portraits.ts
 * @description Copies the member portraits `vfu votes-sync` downloads
 * (`{data}/legislators/portraits/{bioguide}.jpg`) to
 * `public/images/legislators/`, where the site serves them. Runs first in
 * `npm run finder:index`, so the finder knows which members have one.
 *
 * Only portraits a legislator file names are copied, and the folder is
 * cleared first, so a portrait a member no longer has is not served.
 *
 * ```bash
 * npm run portraits
 * ```
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { HEADSHOT_DIR } from '../src/utils/headshot.js';
import { VOTES_DATA_DIR, loadVotesData, type VotesData } from '../src/utils/votesData.js';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/**
 * @returns How many portraits were copied
 */
export function copyPortraits(options: { data?: VotesData; dataDir?: string; publicDir?: string } = {}): number {
  const dataDir = options.dataDir ?? VOTES_DATA_DIR;
  const data = options.data ?? loadVotesData(dataDir);
  const outDir = path.join(options.publicDir ?? path.join(REPO_ROOT, 'public'), HEADSHOT_DIR);
  fs.rmSync(outDir, { recursive: true, force: true });
  fs.mkdirSync(outDir, { recursive: true });
  let copied = 0;
  for (const leg of data.legislators.values()) {
    if (!leg.portrait.file) continue;
    const from = path.join(dataDir, 'legislators', leg.portrait.file);
    if (!fs.existsSync(from)) throw new Error(`${leg.bioguide}: portrait ${leg.portrait.file} is named but missing`);
    fs.copyFileSync(from, path.join(outDir, `${leg.bioguide}.jpg`));
    copied++;
  }
  return copied;
}

if (process.argv[1] && import.meta.url === `file://${process.argv[1]}`) {
  try {
    console.log(`portraits: ${copyPortraits()} copied to public/${HEADSHOT_DIR}`);
  } catch (err: unknown) {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  }
}
