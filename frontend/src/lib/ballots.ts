/**
 * ballots — who voted, and who did not.
 *
 * A run that counts ballots says so resident by resident: a choice, a blank
 * paper, or nobody at the polls. Older recordings only say that a round
 * settled things, and then everyone who could vote did.
 */
export interface BallotOnRecord {
  option: string | null;
  reason?: string | null;
}

/** No ballot at all, as opposed to a blank one. */
export const stayedAway = (ballot: BallotOnRecord): boolean => ballot.option === null && !/blank/i.test(ballot.reason ?? "");

/** They have been to the polls, as far as the record has got. */
export function hasVoted(
  who: { id: string; can_vote?: boolean; decided?: boolean }, ballots: Readonly<Record<string, BallotOnRecord>>,
): boolean {
  if (who.can_vote === false) return false;
  const ballot = ballots[who.id];
  if (ballot) return !stayedAway(ballot);
  return Boolean(who.decided) && Object.keys(ballots).length === 0;
}
