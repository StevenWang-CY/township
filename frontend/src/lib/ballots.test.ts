import { describe, expect, it } from "vitest";
import { hasVoted, stayedAway } from "./ballots";

const ballots = {
  ana: { option: "yes", reason: "Went with yes." },
  ben: { option: null, reason: "Could not choose, so I left it blank." },
  cy: { option: null, reason: "Did not make it to the polls." },
};

describe("ballots", () => {
  it("tells a blank paper from an empty booth", () => {
    expect(stayedAway(ballots.ana)).toBe(false);
    expect(stayedAway(ballots.ben)).toBe(false);
    expect(stayedAway(ballots.cy)).toBe(true);
  });

  it("gives nobody a sticker who was not there", () => {
    const went = (id: string, over = {}) => hasVoted({ id, decided: true, ...over }, ballots);
    expect(["ana", "ben", "cy", "dee"].map((id) => went(id))).toEqual([true, true, false, false]);
    // The record holds a ballot for somebody whose own story gives them none.
    expect(went("ana", { can_vote: false })).toBe(false);
  });

  it("takes the round's word where no ballots were kept", () => {
    expect(hasVoted({ id: "ana", decided: true }, {})).toBe(true);
    expect(hasVoted({ id: "ana" }, {})).toBe(false);
    expect(hasVoted({ id: "ana", decided: true, can_vote: false }, {})).toBe(false);
  });
});
