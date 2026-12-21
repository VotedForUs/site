/**
 * Reads a page's microdata the way the HTML standard says to
 * (https://html.spec.whatwg.org/multipage/microdata.html).
 *
 * The npm validators have readers of their own, but both ignore `itemref` and
 * take the text of a `<time>` or the emptiness of a `<link>` for its value, so
 * they report errors a page does not have. They are given what this reads,
 * as JSON-LD, instead.
 */
import { parse, type DefaultTreeAdapterTypes as T } from 'parse5';

/** A property's value: text, or another item. */
export type MicrodataValue = string | MicrodataItem;

export type MicrodataItem = {
  /** Full type IRIs, as written in `itemtype`. */
  types: string[];
  id?: string;
  properties: Record<string, MicrodataValue[]>;
};

const SCHEMA_ORG = /^https?:\/\/schema\.org\//;
const SRC_TAGS = new Set(['audio', 'embed', 'iframe', 'img', 'source', 'track', 'video']);
const HREF_TAGS = new Set(['a', 'area', 'link']);

const isElement = (node: T.Node): node is T.Element => 'tagName' in node;
// A <template>'s contents hang off `content`, not `childNodes`, so they are
// skipped here as they are by a browser: they are not in the page.
const childElements = (node: T.Node): T.Element[] => ('childNodes' in node ? node.childNodes.filter(isElement) : []);
const attr = (el: T.Element, name: string): string | undefined => el.attrs.find((a) => a.name === name)?.value;
const tokens = (value: string | undefined): string[] => (value ?? '').split(/\s+/).filter(Boolean);

function textContent(node: T.Node): string {
  if ('value' in node) return node.value;
  return 'childNodes' in node ? node.childNodes.map(textContent).join('') : '';
}

/** An absolute URL, or '' when there is none to resolve. */
function resolveUrl(value: string | undefined, base: string): string {
  return value && URL.canParse(value, base) ? new URL(value, base).href : '';
}

/** The value of a property element that is not itself an item. */
function propertyValue(el: T.Element, base: string): string {
  const tag = el.tagName;
  if (tag === 'meta') return attr(el, 'content') ?? '';
  if (SRC_TAGS.has(tag)) return resolveUrl(attr(el, 'src'), base);
  if (HREF_TAGS.has(tag)) return resolveUrl(attr(el, 'href'), base);
  if (tag === 'object') return resolveUrl(attr(el, 'data'), base);
  if (tag === 'data' || tag === 'meter') return attr(el, 'value') ?? '';
  if (tag === 'time') return attr(el, 'datetime') ?? textContent(el);
  return textContent(el);
}

/**
 * Every top-level item in a page: an `itemscope` that is not some other item's
 * property. A property that names another item on the page by its `itemid` is
 * given that item in place of the address, as validator.schema.org does.
 *
 * @param html - The page
 * @param pageUrl - Its address, which relative links resolve against
 */
export function readMicrodata(html: string, pageUrl: string): MicrodataItem[] {
  const all: T.Element[] = [];
  const byId = new Map<string, T.Element>();
  const walk = (node: T.Node) => {
    for (const el of childElements(node)) {
      all.push(el);
      const id = attr(el, 'id');
      if (id && !byId.has(id)) byId.set(id, el);
      walk(el);
    }
  };
  walk(parse(html));

  const base = resolveUrl(attr(all.find((el) => el.tagName === 'base') ?? all[0], 'href'), pageUrl) || pageUrl;
  const scopes = new Map<T.Element, MicrodataItem>();

  const readItem = (scope: T.Element): MicrodataItem => {
    const done = scopes.get(scope);
    if (done) return done;
    const item: MicrodataItem = { types: tokens(attr(scope, 'itemtype')), properties: {} };
    // Kept before its properties are read, so an item that names itself through itemref ends.
    scopes.set(scope, item);
    const id = attr(scope, 'itemid')?.trim();
    if (id) item.id = resolveUrl(id, base) || id;

    const pending = [...childElements(scope)];
    for (const ref of tokens(attr(scope, 'itemref'))) {
      const el = byId.get(ref);
      if (el) pending.push(el);
    }
    const seen = new Set<T.Element>([scope]);
    while (pending.length) {
      const el = pending.shift()!;
      if (seen.has(el)) continue;
      seen.add(el);
      const nested = attr(el, 'itemscope') !== undefined;
      for (const name of tokens(attr(el, 'itemprop'))) {
        (item.properties[name] ??= []).push(nested ? readItem(el) : propertyValue(el, base).trim());
      }
      // A nested item owns its own subtree.
      if (!nested) pending.unshift(...childElements(el));
    }
    return item;
  };

  const elements = all.filter((el) => attr(el, 'itemscope') !== undefined);
  for (const el of elements) readItem(el);
  const byItemId = new Map([...scopes.values()].filter((i) => i.id).map((i) => [i.id!, i]));
  for (const item of scopes.values()) {
    for (const [name, values] of Object.entries(item.properties)) {
      // An item's own address (`url`) names itself; that is not a link to follow.
      item.properties[name] = values.map((v) => {
        const target = typeof v === 'string' ? byItemId.get(v) : undefined;
        return target && name !== 'url' && target !== item ? target : v;
      });
    }
  }
  return elements.filter((el) => attr(el, 'itemprop') === undefined).map(readItem);
}

/** A type or property without its schema.org address: `Person`, not `https://schema.org/Person`. */
export function shortName(iri: string): string {
  return iri.replace(SCHEMA_ORG, '');
}

/**
 * An item as JSON-LD, holding only what schema.org defines: a property from
 * another vocabulary (an absolute address, such as ELI-DL's counts) is legal
 * microdata that a schema.org validator can say nothing about.
 *
 * @param item - The item
 * @param path - The items it is inside of; an item is never written within itself
 */
export function toJsonLd(item: MicrodataItem, path: MicrodataItem[] = []): Record<string, unknown> {
  const types = item.types.map(shortName);
  const node: Record<string, unknown> = path.length ? {} : { '@context': 'https://schema.org' };
  if (types.length) node['@type'] = types.length === 1 ? types[0] : types;
  if (item.id) node['@id'] = item.id;
  for (const [iri, values] of Object.entries(item.properties)) {
    const name = shortName(iri);
    if (/^[a-z][a-z0-9+.-]*:/i.test(name)) continue;
    const out = values.map((v) => {
      if (typeof v === 'string') return shortName(v);
      return v === item || path.includes(v) ? { '@id': v.id } : toJsonLd(v, [...path, item]);
    });
    node[name] = out.length === 1 ? out[0] : out;
  }
  return node;
}
