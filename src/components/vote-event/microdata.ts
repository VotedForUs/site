/**
 * The vocabulary one vote's HTML is written in, and a reader for it.
 *
 * schema.org only. The vote is the chamber's own VoteAction, and everything
 * it produced is a `result` of it:
 *
 *   the vote          VoteAction: agent = the chamber (GovernmentOrganization),
 *                     object = the Legislation, name = the question, startTime,
 *                     actionStatus = CompletedActionStatus
 *   its outcome       result: a Thing named "Passed", "Rejected", …
 *   its counts        result: a PropertyValue per cast (name, value, propertyID)
 *   who voted how     result: an ItemList whose itemListElement is each
 *                     member's VoteAction — agent (Person: identifier, name,
 *                     jobTitle, affiliation, workLocation), actionOption, and
 *                     object = the chamber's vote, by its itemid
 *
 * A member's `object` is the vote, not the bill, so a member has one vote per
 * vote even where a page shows several votes on one bill.
 *
 * Every IRI is here, so a change of vocabulary is a change to this file.
 */

const SCHEMA_ORG = 'https://schema.org/';

export const SCHEMA = {
  voteAction: `${SCHEMA_ORG}VoteAction`,
  person: `${SCHEMA_ORG}Person`,
  legislation: `${SCHEMA_ORG}Legislation`,
  organization: `${SCHEMA_ORG}Organization`,
  governmentOrganization: `${SCHEMA_ORG}GovernmentOrganization`,
  administrativeArea: `${SCHEMA_ORG}AdministrativeArea`,
  itemList: `${SCHEMA_ORG}ItemList`,
  propertyValue: `${SCHEMA_ORG}PropertyValue`,
  thing: `${SCHEMA_ORG}Thing`,
  completed: `${SCHEMA_ORG}CompletedActionStatus`,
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

/**
 * Every top-level item under an element: an `itemscope` that is no other
 * item's property, the way a crawler lists what a page holds.
 *
 * @param root - Where to look
 */
export function topLevelItems(root: ParentNode): MicrodataItem[] {
  return [...root.querySelectorAll('[itemscope]:not([itemprop])')].map(readItem);
}
