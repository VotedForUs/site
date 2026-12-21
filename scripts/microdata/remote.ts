/**
 * Sends a page to https://validator.schema.org and reads back what it found.
 *
 * This is the request the validator's own page makes. It is not a documented
 * API and may change or refuse without notice, so nothing automatic depends on
 * it: it is for running by hand (`npm run microdata:remote`).
 */
import type { PageReport, Problem } from './check.js';

const ENDPOINT = 'https://validator.schema.org/validate';

type RemoteError = { errorType?: unknown; args?: unknown; ownerToSeverity?: Record<string, unknown> };
type RemoteGroup = { type?: unknown; nodes?: unknown[] };

/** The reply was not the shape it had when this was written, as opposed to a page with errors. */
export class RemoteFormatError extends Error {}

/**
 * Read the validator's reply.
 *
 * @param body - The response text: JSON after a `)]}'` line
 */
export function parseRemoteReply(body: string): PageReport {
  let reply: { errors?: RemoteError[]; tripleGroups?: RemoteGroup[] };
  try {
    reply = JSON.parse(body.replace(/^\)\]\}'\s*/, ''));
  } catch {
    throw new RemoteFormatError(`${ENDPOINT} did not reply with JSON`);
  }
  if (!Array.isArray(reply?.errors) || !Array.isArray(reply.tripleGroups)) {
    throw new RemoteFormatError(`${ENDPOINT} replied in a form this script does not know`);
  }
  const problems = new Map<string, Problem>();
  for (const { errorType, args, ownerToSeverity } of reply.errors) {
    const message = `${errorType}: ${Array.isArray(args) ? args.join(', ') : ''}`;
    const severity = Object.values(ownerToSeverity ?? {}).includes('WARNING') ? 'warning' : 'error';
    const known = problems.get(message);
    if (known) known.count++;
    else problems.set(message, { severity, message, count: 1 });
  }
  const types = Object.fromEntries(reply.tripleGroups.map((g) => [String(g.type), g.nodes?.length ?? 0]));
  return { types, problems: [...problems.values()] };
}

/**
 * Check one page with validator.schema.org.
 *
 * @param html - The page
 */
export async function checkPageRemotely(html: string): Promise<PageReport> {
  const res = await fetch(ENDPOINT, { method: 'POST', body: new URLSearchParams({ html }) });
  if (!res.ok) throw new RemoteFormatError(`${ENDPOINT}: ${res.status}`);
  return parseRemoteReply(await res.text());
}
