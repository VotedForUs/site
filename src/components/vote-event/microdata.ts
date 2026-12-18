/**
 * The vocabulary one vote's HTML is written in, and a reader for it.
 *
 * No single vocabulary covers a recorded vote in a legislature, so the markup
 * uses schema.org types (what search engines and validators read) and borrows
 * properties from the European Parliament's ELI-DL ontology where schema.org
 * has none. Microdata allows any absolute URL as a property name, so a
 * borrowed property needs no prefix or context.
 *
 *   the vote          schema.org Event, additionalType ELI-DL Vote
 *   its counts        ELI-DL number_of_votes_favor / _against
 *   what it was on    schema.org Legislation (about)
 *   each member's     schema.org VoteAction, attached to the vote with
 *   vote              ELI-DL consists_of, carrying agent (Person) and actionOption
 *
 * Every IRI is here, so a change of vocabulary is a change to this file.
 */

const ELI_DL = 'http://data.europa.eu/eli/eli-draft-legislation-ontology#';

export const SCHEMA = {
  event: 'https://schema.org/Event',
  voteAction: 'https://schema.org/VoteAction',
  person: 'https://schema.org/Person',
  legislation: 'https://schema.org/Legislation',
  organization: 'https://schema.org/Organization',
  governmentOrganization: 'https://schema.org/GovernmentOrganization',
} as const;

export const ELI = {
  vote: `${ELI_DL}Vote`,
  favor: `${ELI_DL}number_of_votes_favor`,
  against: `${ELI_DL}number_of_votes_against`,
  consistsOf: `${ELI_DL}consists_of`,
} as const;

/** A microdata item: its types, id, and properties (a value is text or a nested item). */
export type MicrodataItem = {
  type: string[];
  id?: string;
  properties: Record<string, Array<string | MicrodataItem>>;
};

/** The value of a property element that is not itself an item (HTML microdata §5.4). */
function propertyValue(el: Element): string {
  const tag = el.localName;
  if (tag === 'meta') return el.getAttribute('content') ?? '';
  if (['audio', 'embed', 'iframe', 'img', 'source', 'track', 'video'].includes(tag)) return (el as HTMLImageElement).src ?? '';
  if (['a', 'area', 'link'].includes(tag)) return (el as HTMLAnchorElement).href ?? el.getAttribute('href') ?? '';
  if (tag === 'object') return el.getAttribute('data') ?? '';
  if (tag === 'data' || tag === 'meter') return el.getAttribute('value') ?? '';
  if (tag === 'time') return el.getAttribute('datetime') ?? el.textContent ?? '';
  return el.textContent?.trim() ?? '';
}

/**
 * Read an item from an element with `itemscope`: its own subtree and anything
 * it names with `itemref`, never descending into a nested item's properties.
 *
 * @param scope - An element with `itemscope`
 */
export function readItem(scope: Element): MicrodataItem {
  const item: MicrodataItem = {
    type: (scope.getAttribute('itemtype') ?? '').split(/\s+/).filter(Boolean),
    properties: {},
  };
  const id = scope.getAttribute('itemid');
  if (id) item.id = id;

  const root = scope.getRootNode() as Document | ShadowRoot;
  const pending: Element[] = [...scope.children];
  for (const ref of (scope.getAttribute('itemref') ?? '').split(/\s+/).filter(Boolean)) {
    const el = root.getElementById?.(ref);
    if (el) pending.push(el);
  }
  const seen = new Set<Element>();
  while (pending.length) {
    const el = pending.shift()!;
    if (seen.has(el)) continue;
    seen.add(el);
    const names = (el.getAttribute('itemprop') ?? '').split(/\s+/).filter(Boolean);
    const isItem = el.hasAttribute('itemscope');
    if (names.length) {
      const value = isItem ? readItem(el) : propertyValue(el);
      for (const name of names) (item.properties[name] ??= []).push(value);
    }
    // A nested item owns its own subtree.
    if (!isItem) pending.push(...el.children);
  }
  return item;
}

/** The first text value of a property, or ''. */
export function textOf(item: MicrodataItem, name: string): string {
  const v = item.properties[name]?.[0];
  return typeof v === 'string' ? v : '';
}

/** The nested items under a property. */
export function itemsOf(item: MicrodataItem, name: string): MicrodataItem[] {
  return (item.properties[name] ?? []).filter((v): v is MicrodataItem => typeof v !== 'string');
}
