/**
 * Checks one page's microdata without the network, three ways:
 *
 *   schemata-validator                types and properties exist; a property
 *                                     holds a kind of value it allows
 *   @adobe/structured-data-validator  a property is on a type that has it
 *   this file                         what no vocabulary knows: a vote names a
 *                                     member, their position and what it was on,
 *                                     and nothing is empty
 *
 * Neither package covers the other's part.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import AdobeValidator from '@adobe/structured-data-validator';
import { SchemataValidator } from 'schemata-validator';
import { readMicrodata, shortName, toJsonLd, type MicrodataItem } from './read.js';

/** Pinned, so a new schema.org release cannot fail a page that did not change. */
export const SCHEMA_ORG_VERSION = '30.0';

export type Problem = { severity: 'error' | 'warning'; message: string; count: number };
export type PageReport = { types: Record<string, number>; problems: Problem[] };

/**
 * The schema.org vocabulary: downloaded once, then read from disk.
 *
 * @param cacheDir - Where to keep it (git-ignored)
 */
export async function loadVocabulary(cacheDir: string): Promise<unknown> {
  const file = path.join(cacheDir, `schemaorg-${SCHEMA_ORG_VERSION}.jsonld`);
  if (!fs.existsSync(file)) {
    const url = `https://schema.org/version/${SCHEMA_ORG_VERSION}/schemaorg-all-https.jsonld`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`${url}: ${res.status}`);
    const text = await res.text();
    JSON.parse(text);
    fs.mkdirSync(cacheDir, { recursive: true });
    fs.writeFileSync(file, text);
  }
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

const isItem = (v: unknown): v is MicrodataItem => typeof v === 'object';
const typeName = (item: MicrodataItem) => item.types.map(shortName).join(' ') || 'item with no type';

/** Each item once, however many others point at it. */
function everyItem(items: MicrodataItem[]): Set<MicrodataItem> {
  const found = new Set<MicrodataItem>();
  const visit = (item: MicrodataItem) => {
    if (found.has(item)) return;
    found.add(item);
    Object.values(item.properties).flat().filter(isItem).forEach(visit);
  };
  items.forEach(visit);
  return found;
}

/**
 * This site's own rules.
 *
 * @param items - The page's top-level items
 */
export function siteProblems(items: MicrodataItem[]): string[] {
  const problems: string[] = [];
  const cast = new Set<string>();
  for (const item of everyItem(items)) {
    const type = typeName(item);
    if (!item.types.length) problems.push('An item has no itemtype');
    for (const [name, values] of Object.entries(item.properties)) {
      if (values.includes('')) problems.push(`${type}.${shortName(name)} is empty`);
    }
    if (type !== 'VoteAction') continue;

    const { agent = [], actionOption = [], object = [] } = item.properties;
    const member = agent.find(isItem);
    if (!member?.properties.name) problems.push('A VoteAction does not name its member (agent, with a name)');
    if (!actionOption.length) problems.push("A VoteAction does not give the member's position (actionOption)");
    const on = object[0];
    if (!object.length || (isItem(on) && !on.properties.name && !on.properties.identifier)) {
      problems.push('A VoteAction does not say what the vote was on (object)');
    }
    const memberId = member?.properties.identifier?.[0];
    const voteId = isItem(on) ? on.id : on;
    if (memberId && voteId) {
      const key = `${memberId} on ${voteId}`;
      if (cast.has(key)) problems.push(`More than one VoteAction for ${key}`);
      cast.add(key);
    }
  }
  return problems;
}

/**
 * Check one page.
 *
 * @param html - The page
 * @param pageUrl - Its address
 * @param vocabulary - From {@link loadVocabulary}
 */
export async function checkPage(html: string, pageUrl: string, vocabulary: unknown): Promise<PageReport> {
  const items = readMicrodata(html, pageUrl);
  const types: Record<string, number> = {};
  for (const item of items) types[typeName(item)] = (types[typeName(item)] ?? 0) + 1;

  // A House vote repeats one mistake 435 times: say it once, with the count.
  const problems = new Map<string, Problem>();
  const add = (severity: Problem['severity'], message: string) => {
    const known = problems.get(message);
    if (known) known.count++;
    else problems.set(message, { severity, message, count: 1 });
  };
  for (const message of siteProblems(items)) add('error', message);
  if (!items.length) return { types, problems: [...problems.values()] };

  const nodes = items.map((item) => toJsonLd(item));
  const schemata = await new SchemataValidator({ data: nodes.map((n) => JSON.stringify(n)) }).validate();
  for (const { type, message } of (schemata ?? []).flatMap((r) => r.result ?? [])) add(type, message);

  const adobe = await new AdobeValidator(vocabulary).validate({ jsonld: { items: nodes }, microdata: {}, rdfa: {} });
  for (const { severity, issueMessage } of adobe) {
    // It calls a property on the wrong type a warning. Here that is a mistake.
    const misplaced = issueMessage.includes('not supported by the schema.org specification');
    add(severity === 'ERROR' || misplaced ? 'error' : 'warning', issueMessage);
  }
  return { types, problems: [...problems.values()] };
}
