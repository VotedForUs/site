/**
 * Checks one page's microdata, without the network: against schema.org's
 * vocabulary (`validate.ts`), and by this site's own rules, which are about
 * votes and so belong to pages alone. The Storybook panel does not use them.
 */
import { everyItem, isItem, readMicrodata, type MicrodataItem } from './read.js';
import { typeName, validateItems } from './validate.js';

export type Problem = { severity: 'error' | 'warning'; message: string; count: number };
export type PageReport = { types: Record<string, number>; problems: Problem[] };

/** The same problem said once, with how many times it was found. */
export function countProblems(problems: Array<Omit<Problem, 'count'>>): Problem[] {
  const counted = new Map<string, Problem>();
  for (const { severity, message } of problems) {
    const known = counted.get(message);
    if (known) known.count++;
    else counted.set(message, { severity, message, count: 1 });
  }
  return [...counted.values()];
}

/**
 * The site's own rules, which no vocabulary knows: a vote names a member, their position and what it
 * was on, once per member.
 *
 * @param items - The page's top-level items
 */
export function siteProblems(items: MicrodataItem[]): string[] {
  const problems: string[] = [];
  const cast = new Set<string>();
  for (const item of everyItem(items)) {
    if (typeName(item) !== 'VoteAction') continue;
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
 */
export function checkPage(html: string, pageUrl: string): PageReport {
  const items = readMicrodata(html, pageUrl);
  const types: Record<string, number> = {};
  for (const item of items) types[typeName(item)] = (types[typeName(item)] ?? 0) + 1;
  const votes = siteProblems(items).map((message) => ({ severity: 'error' as const, message }));
  return { types, problems: countProblems([...votes, ...validateItems(items)]) };
}
