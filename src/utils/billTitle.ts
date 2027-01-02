/**
 * Bill titles, as the site shows them.
 *
 * A bill reads by, in order: its editorial title
 * (`src/content/editorial/bill-titles/{billId}.json`), its popular title, or
 * Congress.gov's display title (`BillFile.title`). Whichever it is goes
 * through the same clean-up: disapproval boilerplate, acronyms, and the long
 * boilerplate tails.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { BillFile } from '@votedforus/votes/types';
import { cleanDisapprovalTitle } from './cleanDisapprovalTitle.js';
import { applyAcronyms, type AcronymEntry } from './applyAcronyms.js';
import { shortenBillTitleBoilerplate } from './shortenBillTitleBoilerplate.js';

const SITE_SRC_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const EDITORIAL_DIR = path.join(SITE_SRC_DIR, 'content', 'editorial');
const BILL_TITLES_DIR = path.join(EDITORIAL_DIR, 'bill-titles');
const ACRONYMS_PATH = path.join(EDITORIAL_DIR, 'acronyms.json');

let cachedAcronyms: AcronymEntry[] | null = null;

export function getAcronyms(): AcronymEntry[] {
  if (cachedAcronyms) return cachedAcronyms;
  try {
    const data = JSON.parse(fs.readFileSync(ACRONYMS_PATH, 'utf8')) as { acronyms?: AcronymEntry[] };
    cachedAcronyms = Array.isArray(data?.acronyms) ? data.acronyms : [];
  } catch {
    cachedAcronyms = [];
  }
  return cachedAcronyms;
}

/** The bill fields a title needs. */
export type BillForTitle = Pick<BillFile, 'id' | 'title' | 'titles'>;

type EditorialBill = { title?: unknown; nickname?: unknown; abbreviation?: unknown };

function readEditorial(billId: string): EditorialBill | null {
  try {
    return JSON.parse(fs.readFileSync(path.join(BILL_TITLES_DIR, `${billId}.json`), 'utf8')) as EditorialBill;
  } catch {
    return null;
  }
}

const text = (value: unknown): string | undefined =>
  typeof value === 'string' && value.trim() ? value.trim() : undefined;

/** The editorial title for a bill, if one is authored. */
export function getEditorialBillTitle(billId: string): string | undefined {
  return text(readEditorial(billId)?.title);
}

/** Authored aliases (nickname, abbreviation) for the finder's alias match; [] is normal. */
export function getEditorialBillAliases(billId: string): string[] {
  const data = readEditorial(billId);
  if (!data) return [];
  return [text(data.nickname), text(data.abbreviation)].filter((v): v is string => !!v);
}

/** Whether an editorial entry exists for a bill. */
export function editorialBillTitleExists(billId: string): boolean {
  return fs.existsSync(path.join(BILL_TITLES_DIR, `${billId}.json`));
}

const tidy = (title: string): string =>
  shortenBillTitleBoilerplate(applyAcronyms(cleanDisapprovalTitle(title), getAcronyms()));

/** The title the site shows for a bill. */
export function getBestBillTitle(bill: BillForTitle): string {
  const editorial = getEditorialBillTitle(bill.id);
  if (editorial) return tidy(editorial);
  const popular = bill.titles.find(t => t.titleType === 'Popular Titles')?.title?.trim();
  if (popular) return tidy(popular);
  return tidy(bill.title.trim() || 'Untitled bill');
}

/**
 * The bill's official title, untouched: the first "Official Title" Congress.gov
 * lists, else its display title. Shown beneath a shorter title, and searched
 * for the bills it cites.
 */
export function getOfficialBillTitle(bill: Pick<BillFile, 'title' | 'titles'>): string {
  return bill.titles.find(t => t.titleType?.startsWith('Official Title'))?.title?.trim() || bill.title;
}
