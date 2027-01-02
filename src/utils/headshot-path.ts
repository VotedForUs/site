/**
 * Where the site serves a member's portrait — no filesystem, so the browser
 * can import it. Whether one is held is `headshot.ts`'s question.
 */

/** Public folder of member portraits. */
export const HEADSHOT_PUBLIC_DIR = 'images/legislators';

/** The public path for a member's portrait, whether or not it exists. */
export function headshotPath(bioguideId: string): string {
  return `/${HEADSHOT_PUBLIC_DIR}/${bioguideId}.jpg`;
}
