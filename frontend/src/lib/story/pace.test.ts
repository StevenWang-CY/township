import { describe, expect, it } from "vitest";
import { NEWS_SHARE as PLAYED_NEWS_SHARE, TURN_AT as PLAYED_TURN_AT } from "../../demo/score.ts";
import { NEWS_SHARE, TURN_AFTER, TURN_AT, captionMs, newsMs, pageMs, pagesMs, turnMs } from "./pace.ts";

describe("time to read", () => {
  it("holds a page for its length and a breath, and never flashes one", () => {
    expect(pageMs("Yes.")).toBe(1500);
    expect(pageMs("x".repeat(85))).toBe(5650);
  });

  it("splits a scene where the player does", () => {
    expect([TURN_AT, NEWS_SHARE]).toEqual([PLAYED_TURN_AT, PLAYED_NEWS_SHARE]);
  });

  it("gives a change of mind time to be read before it and after it", () => {
    const [setup, after] = ["It had been on her mind since the station, she said, all that week.", "She let go of the pier."];
    const ms = turnMs(setup, after);
    expect(ms * TURN_AT).toBeGreaterThanOrEqual(captionMs(setup));
    expect(ms * (1 - TURN_AFTER)).toBeGreaterThanOrEqual(captionMs(after));
  });

  it("gives a headline time to be read and the answer time to be heard", () => {
    const answer = ["Rajan has washed my dishes for twelve years, never late, never complains,", "and I know his papers are not right"];
    expect(newsMs("The news said Parsippany.", "ICE Enforcement Increases", answer) * (1 - NEWS_SHARE)).toBeGreaterThanOrEqual(pagesMs(answer));
    expect(newsMs("The news said Parsippany.", "ICE Enforcement Increases", []) * NEWS_SHARE).toBeGreaterThanOrEqual(2500);
  });
});
