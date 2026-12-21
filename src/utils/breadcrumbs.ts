/**
 * Build breadcrumb list from the current pathname.
 * Single source of truth: no need to repeat crumb arrays in every page.
 */

import { parseVoteId } from '@votedforus/votes';
import { formatLegislationIdentifier } from './billLegislationFormat.js';
import { isBillId, isVoteId } from './voteLinks.js';

export interface BreadcrumbItem {
  label: string;
  href: string;
}

export function getBreadcrumbsFromPath(
  pathname: string,
  options?: { pageTitle?: string; labels?: Record<string, string>; base?: string }
): BreadcrumbItem[] {
  const base = (options?.base ?? '/').replace(/\/+$/, '');
  const within = base && (pathname === base || pathname.startsWith(`${base}/`)) ? pathname.slice(base.length) : pathname;
  const segments = within.split('/').filter(Boolean);
  const home = { label: 'Votes', href: `${base}/` };
  if (segments.length === 0) {
    return [home];
  }

  const crumbs: BreadcrumbItem[] = [home];
  const pageTitle = options?.pageTitle;

  for (let i = 0; i < segments.length; i++) {
    // The votes list is the home page; there is no /votes page to link to.
    if (i === 0 && segments[0] === 'votes') continue;
    const href = `${base}/` + segments.slice(0, i + 1).join('/');
    const isLast = i === segments.length - 1;
    let label: string;

    if (isLast && pageTitle) {
      label = pageTitle;
    } else {
      label = options?.labels?.[segments[i]] ?? labelForSegment(segments, i);
    }
    crumbs.push({ label, href });
  }

  return crumbs;
}

/**
 * Default crumb label for one path segment.
 *
 * @param segments - Path parts after the leading slash
 * @param index - Segment being labelled
 * @returns Display label
 */
function labelForSegment(segments: string[], index: number): string {
  const seg = segments[index];

  if (index === 0) {
    if (seg === 'bills') return 'Bills';
    if (seg === 'members') return 'Members';
    if (seg === 'about') return 'About';
    return seg.charAt(0).toUpperCase() + seg.slice(1);
  }

  if (segments[0] === 'bills' && index === 1 && isBillId(seg)) {
    const [, type, number] = seg.split('-');
    return formatLegislationIdentifier(type, number);
  }

  if (segments[0] === 'votes') {
    if (index === 1 && isVoteId(seg)) return voteLabel(seg);
    if (index === 2) return seg; // bioguide on a shared card
  }

  if (segments[0] === 'members' && index === 1) {
    if (seg === 'senate') return 'Senate';
    if (seg === 'house') return 'House';
    return seg; // bioguideId, unless the page passed a name for it
  }

  return seg;
}

/** "Senate roll 3", "House voice vote" or "Senate unanimous consent". */
function voteLabel(voteId: string): string {
  const ref = parseVoteId(voteId);
  if (!ref) return voteId;
  const chamber = ref.chamber === 'senate' ? 'Senate' : 'House';
  if (ref.kind === 'roll-call') return `${chamber} roll ${ref.rollNumber}`;
  return `${chamber} ${ref.kind === 'voice' ? 'voice vote' : 'unanimous consent'}`;
}
