/**
 * @file build-schema-vocabulary.ts
 * @description Writes `scripts/microdata/vocabulary.json`: the types,
 * properties and list values schema.org defines, without its prose, from its
 * published vocabulary. Committed, so checking microdata needs no network.
 * Run it to move to a new schema.org release:
 *
 * ```bash
 * npm run microdata:vocabulary -- 30.0
 * ```
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Vocabulary } from './microdata/validate.js';

type Ref = { '@id': string };
type Term = {
  '@id': string;
  '@type': string | string[];
  'rdfs:subClassOf'?: Ref | Ref[];
  'schema:domainIncludes'?: Ref | Ref[];
  'schema:rangeIncludes'?: Ref | Ref[];
  'schema:supersededBy'?: Ref | Ref[];
};

const PREFIX = 'schema:';
const list = <T>(value: T | T[] | undefined): T[] => (value === undefined ? [] : Array.isArray(value) ? value : [value]);
/** The schema.org names among some references; the rest are other vocabularies'. */
const names = (ids: string[]) => ids.filter((id) => id.startsWith(PREFIX)).map((id) => id.slice(PREFIX.length)).sort();
const refs = (value: Ref | Ref[] | undefined) => names(list(value).map((r) => r['@id']));

/**
 * Reduce schema.org's JSON-LD to what a check needs.
 *
 * @param version - The release it is
 * @param graph - Its `@graph`
 */
export function buildVocabulary(version: string, graph: Term[]): Vocabulary {
  const vocabulary: Vocabulary = { version, types: {}, properties: {}, members: {} };
  for (const term of [...graph].sort((a, b) => (a['@id'] < b['@id'] ? -1 : 1))) {
    const [name] = names([term['@id']]);
    if (!name) continue;
    const kinds = list(term['@type']);
    const [supersededBy] = refs(term['schema:supersededBy']);
    if (kinds.includes('rdf:Property')) {
      vocabulary.properties[name] = {
        on: refs(term['schema:domainIncludes']),
        range: refs(term['schema:rangeIncludes']),
        ...(supersededBy && { supersededBy }),
      };
    } else if (kinds.includes('rdfs:Class')) {
      vocabulary.types[name] = { parents: refs(term['rdfs:subClassOf']), ...(supersededBy && { supersededBy }) };
    }
    // A list's value is typed as the list it is in: CompletedActionStatus is an ActionStatusType.
    const lists = names(kinds);
    if (lists.length && !lists.includes('DataType')) vocabulary.members[name] = lists;
  }
  return vocabulary;
}

/** One term to a line, so a new release reads as a diff. */
export function formatVocabulary(vocabulary: Vocabulary): string {
  const section = (terms: object) =>
    `{\n${Object.entries(terms).map(([name, term]) => `    ${JSON.stringify(name)}: ${JSON.stringify(term)}`).join(',\n')}\n  }`;
  const { version, types, properties, members } = vocabulary;
  return `{\n  "version": ${JSON.stringify(version)},\n  "types": ${section(types)},\n  "properties": ${section(properties)},\n  "members": ${section(members)}\n}\n`;
}

if (process.argv[1] && import.meta.url === `file://${process.argv[1]}`) {
  const version = process.argv[2];
  if (!/^\d+\.\d+$/.test(version ?? '')) {
    console.error('Name a schema.org release, such as 30.0 (https://schema.org/docs/releases.html)');
    process.exit(2);
  }
  const url = `https://schema.org/version/${version}/schemaorg-all-https.jsonld`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  const vocabulary = buildVocabulary(version, ((await res.json()) as { '@graph': Term[] })['@graph']);
  const file = path.join(path.dirname(fileURLToPath(import.meta.url)), 'microdata', 'vocabulary.json');
  fs.writeFileSync(file, formatVocabulary(vocabulary));
  console.log(`schema.org ${version}: ${Object.keys(vocabulary.types).length} types, ${Object.keys(vocabulary.properties).length} properties`);
}
