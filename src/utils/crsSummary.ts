/**
 * CRS summaries arrive as Congress.gov's HTML. The site shows them as text
 * with their paragraphs, lists and emphasis, and nothing else: every other
 * tag is dropped (its text kept) and no attribute survives.
 */
import type { BillFile } from '@votedforus/votes/types';

const ALLOWED = new Set(['p', 'ul', 'ol', 'li', 'strong', 'b', 'em', 'i', 'br']);

const escapeText = (text: string) => text.replace(/&(?![a-z]+;|#\d+;|#x[0-9a-f]+;)/gi, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/**
 * @param html - A summary's `text`
 * @returns HTML holding only the allowed tags, without attributes
 */
export function sanitizeSummaryHtml(html: string): string {
  const withoutBlocks = html.replace(/<(script|style|iframe|object)[\s\S]*?<\/\1\s*>/gi, '');
  let out = '';
  let last = 0;
  for (const match of withoutBlocks.matchAll(/<\s*(\/?)\s*([a-z][a-z0-9]*)\b[^>]*>/gi)) {
    out += escapeText(withoutBlocks.slice(last, match.index));
    const [, close, name] = match;
    const tag = name.toLowerCase();
    if (ALLOWED.has(tag)) out += tag === 'br' ? '<br>' : `<${close ? '/' : ''}${tag}>`;
    last = (match.index ?? 0) + match[0].length;
  }
  out += escapeText(withoutBlocks.slice(last));
  // Wrap plain text (some summaries have no tags) in a paragraph.
  return /^\s*</.test(out) ? out : `<p>${out}</p>`;
}

/** The newest CRS summary of a bill, or undefined. Summaries are stored oldest version first. */
export function latestSummary(bill: Pick<BillFile, 'crsSummaries'>): BillFile['crsSummaries'][number] | undefined {
  return bill.crsSummaries.at(-1);
}
