/**
 * @fileoverview Party names for the one-letter codes the vote data stores
 * (`D`, `R`, `I`, `L`).
 */

/** Party name by code. */
export const PARTY_NAMES: Readonly<Record<string, string>> = {
  D: 'Democrat', R: 'Republican', I: 'Independent', L: 'Libertarian',
};

/**
 * The party's name, for a code; an unknown code is shown as it is.
 *
 * @param code - Party code, e.g. `D`
 * @returns e.g. `Democrat`
 */
export function partyName(code: string): string {
  return PARTY_NAMES[code] ?? code;
}
