/**
 * Which recorded votes on a bill are its final chamber votes: the last vote in
 * each chamber on a bill that reached the President or became law.
 *
 * One rule, read by the vote page (through the `recordedVotes` loader) and by
 * the votes list index, so the two can never mark different votes.
 */

/** The action fields the rule reads. */
export type FinalDispositionSource = {
  actions?: { actions?: Array<{ type?: string }> };
};

/**
 * Whether the bill went to the President or became law.
 *
 * @param bill - Raw bill file
 * @returns True when an action has type `BecameLaw` or `President`
 */
export function billHasFinalDisposition(bill: FinalDispositionSource): boolean {
  return (bill.actions?.actions ?? []).some((a) => {
    const t = (a.type ?? '').toLowerCase();
    return t === 'becamelaw' || t === 'president';
  });
}

/**
 * Final-chamber flags for a bill's votes.
 *
 * @param hasFinalDisposition - {@link billHasFinalDisposition} for the bill
 * @param chambers - Each vote's chamber, oldest vote first
 * @returns One flag per vote, in the same order: true for the last House vote
 *   and the last Senate vote, and only when the bill has a final disposition
 */
export function finalChamberVoteFlags(hasFinalDisposition: boolean, chambers: Array<string | undefined>): boolean[] {
  const flags = chambers.map(() => false);
  if (!hasFinalDisposition) return flags;
  const seen = new Set<string>();
  for (let i = chambers.length - 1; i >= 0; i--) {
    const chamber = (chambers[i] ?? '').toLowerCase();
    if ((chamber === 'house' || chamber === 'senate') && !seen.has(chamber)) {
      seen.add(chamber);
      flags[i] = true;
    }
  }
  return flags;
}
