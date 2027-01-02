/**
 * Checks microdata items against schema.org's vocabulary, and for mistakes any
 * microdata can have. Nothing here knows what this site is about; its own
 * rules are in `check.ts`.
 *
 * Runs in Node (`npm run test:microdata`) and in the browser (the Storybook
 * Microdata panel), so both give the same answer.
 */
import data from './vocabulary.json' with { type: 'json' };
import { everyItem, isItem, shortName, type MicrodataItem } from './read.js';

export type Vocabulary = {
  /** The schema.org release. */
  version: string;
  types: Record<string, { parents: string[]; supersededBy?: string }>;
  /** `on`: the types that have it. `range`: the kinds of value it takes. */
  properties: Record<string, { on: string[]; range: string[]; supersededBy?: string }>;
  /** The values of schema.org's lists, and the lists each is in. */
  members: Record<string, string[]>;
};

export type ItemProblem = {
  severity: 'error' | 'warning';
  message: string;
  item: MicrodataItem;
  /** As written in `itemprop`; absent when the problem is the item's own. */
  property?: string;
};

const vocabulary: Vocabulary = data;
export const SCHEMA_ORG_VERSION = vocabulary.version;

const ABSOLUTE = /^[a-z][a-z0-9+.-]*:/i;
const SCHEMA_ORG = /^https?:\/\/schema\.org\//;
const ISO_DATE = /^\d{4}(-\d{2}(-\d{2}(T\d{2}(:\d{2}(:\d{2}(\.\d+)?)?)?(Z|[+-]\d{2}:?\d{2})?)?)?)?$/;

const has = (terms: object, name: string) => Object.hasOwn(terms, name);

/** A type and everything it is a kind of. */
function lineage(type: string, found = new Set<string>()): Set<string> {
  if (found.has(type) || !has(vocabulary.types, type)) return found;
  found.add(type);
  for (const parent of vocabulary.types[type].parents) lineage(parent, found);
  return found;
}
const isAny = (type: string, of: string[]) => {
  const kinds = lineage(type);
  return of.some((t) => kinds.has(t));
};

/** An item's types, or what to call it when it has none. */
export function typeName(item: MicrodataItem): string {
  return item.types.map(shortName).join(' ') || 'item with no type';
}

/** Why a value is not one the property takes, or '' when it is. */
function valueProblem(name: string, range: string[], value: string | MicrodataItem): string {
  if (isItem(value)) {
    const types = value.types.map(shortName).filter((t) => has(vocabulary.types, t));
    // No type, or one from elsewhere: nothing to compare. A Role may stand in for any value.
    if (!types.length || types.some((t) => isAny(t, [...range, 'Role']))) return '';
    return `${name} takes ${range.join(' or ')}, not ${types.join(' ')}`;
  }
  if (!value) return '';
  if (range.every((t) => isAny(t, ['Enumeration']))) {
    const member = shortName(value);
    // A list can be extended by a value from another vocabulary, given as an address.
    if (ABSOLUTE.test(member) || vocabulary.members[member]?.some((l) => isAny(l, range)) || isAny(member, range)) return '';
    return `${name} is one of a list (${range.join(' or ')}), and “${value}” is not in it`;
  }
  if (range.every((t) => t === 'Date' || t === 'DateTime') && !ISO_DATE.test(value)) {
    return `${name} takes a date such as 2026-01-31, not “${value}”`;
  }
  if (range.every((t) => t === 'URL') && !URL.canParse(value)) return `${name} takes an address, not “${value}”`;
  return '';
}

/**
 * Every problem in a set of items, each with the item and property it is on.
 *
 * @param items - Top-level items; those inside them are checked too
 */
export function validateItems(items: MicrodataItem[]): ItemProblem[] {
  const problems: ItemProblem[] = [];
  for (const item of everyItem(items)) {
    const add = (message: string, property?: string, severity: ItemProblem['severity'] = 'error') =>
      problems.push({ severity, message, item, ...(property && { property }) });

    if (!item.types.length) add('An item has no itemtype');
    const known: string[] = [];
    for (const iri of item.types) {
      const type = shortName(iri);
      if (!ABSOLUTE.test(iri)) add(`itemtype is a full address: https://schema.org/${iri}, not ${iri}`);
      else if (!SCHEMA_ORG.test(iri)) continue;
      else if (!has(vocabulary.types, type)) add(`schema.org has no type ${type}`);
      else {
        known.push(type);
        const { supersededBy } = vocabulary.types[type];
        if (supersededBy) add(`${type} is replaced by ${supersededBy}`, undefined, 'warning');
      }
    }

    for (const [iri, values] of Object.entries(item.properties)) {
      const name = shortName(iri);
      if (values.includes('')) add(`${typeName(item)}.${name} is empty`, iri);
      // A property from another vocabulary, or on an item that is not schema.org's.
      if (ABSOLUTE.test(name) || !known.length) continue;
      const property = name.replace(/-(input|output)$/, '');
      if (!has(vocabulary.properties, property)) {
        add(`schema.org has no property ${name}`, iri);
        continue;
      }
      const { on, range, supersededBy } = vocabulary.properties[property];
      if (supersededBy) add(`${name} is replaced by ${supersededBy}`, iri, 'warning');
      if (!known.some((type) => isAny(type, on))) add(`${known.join(' ')} has no property ${name}; it is on ${on.join(', ')}`, iri);
      if (property !== name || !range.length) continue;
      for (const value of values) {
        const message = valueProblem(name, range, value);
        if (message) add(message, iri);
      }
    }
  }
  return problems;
}
