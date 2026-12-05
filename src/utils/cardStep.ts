/**
 * How the vote card reads a step: an arrow key or a horizontal swipe.
 */

/** A swipe has to travel this far sideways, and further sideways than down. */
export const SWIPE_MIN_PX = 48;

/**
 * Which way a touch moved, if it was a swipe.
 *
 * @returns `next` for a swipe left, `prev` for a swipe right, or null
 */
export function swipeDirection(dx: number, dy: number, min = SWIPE_MIN_PX): 'prev' | 'next' | null {
  if (Math.abs(dx) < min || Math.abs(dx) <= Math.abs(dy) * 1.5) return null;
  return dx < 0 ? 'next' : 'prev';
}

/** The key that steps, if any. */
export function keyDirection(key: string): 'prev' | 'next' | null {
  return key === 'ArrowLeft' ? 'prev' : key === 'ArrowRight' ? 'next' : null;
}
