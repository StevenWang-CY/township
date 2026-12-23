import { describe, expect, it } from "vitest";
import { buildCivicEnv, cameToAVote, swingFromEvents } from "./election";
import type { DistrictSummary, RunPlanEntry, SimulationEvent } from "../types/messages";

const PLAN: RunPlanEntry[] = [
  { round: 0, phases: ["converse", "opinion"], day: 1 },
  { round: 1, phases: ["vote"], day: 2 },
  { round: 2, phases: ["converse", "vote"], day: 2 },
  { round: 3, phases: ["results"], day: 2 },
  { round: 4, phases: ["aftermath"], day: 3 },
];

const env = (round: number, plan: RunPlanEntry[] = PLAN, finalSummary: DistrictSummary | null = null) => buildCivicEnv({
  plan, townId: "dover", currentRound: round, totalRounds: plan.length,
  signals: { round, converse: true, news: false, opinion: false, ended: false },
  headlines: [], agents: [], undecidedId: "undecided", finalSummary, labels: {},
});

describe("the polls", () => {
  it("open in the morning and stay open through an hour that is also for talking", () => {
    expect([0, 1, 2, 3, 4].map((r) => env(r).pollsOpen)).toEqual([false, true, true, true, false]);
    expect(env(2).phase).toBe("converse");
  });

  it("open for the deciding phase alone where a run has no days", () => {
    const quick: RunPlanEntry[] = [{ round: 0, phases: ["converse"] }, { round: 1, phases: ["decide"] }];
    expect(env(0, quick).pollsOpen).toBe(false);
    expect(env(1, quick).pollsOpen).toBe(true);
  });
});

describe("a run that is over", () => {
  const town = (mode: string) => ({ mode, tally: { pier: 7, park: 2 }, winner: "pier", margin: 5, margin_pct: 0.5, turnout: 0, undecided: 3, abstained: 0, eligible: 12 });
  const summary = (election?: object) => ({ overall_opinions: { pier: 7, park: 2, undecided: 3 }, town_summaries: [{ town: "dover", opinions: { pier: 7, park: 2, undecided: 3 } }], election }) as unknown as DistrictSummary;
  const stopped = summary({ per_town: { dover: town("straw_poll"), hill: town("straw_poll") } });
  const counted = summary({ per_town: { dover: town("ballots"), hill: town("straw_poll") } });

  it("has no result when it never came to its vote", () => {
    expect(cameToAVote(stopped)).toBe(false);
    expect(env(0, PLAN, stopped)).toMatchObject({ phase: "converse", result: null, opinionRevealed: true });
  });
  it("has one when anybody voted, and in records older than ballots", () => {
    expect([counted, summary(), summary({ per_town: {} })].map(cameToAVote)).toEqual([true, true, true]);
    expect(env(4, PLAN, counted)).toMatchObject({ phase: "results", result: { winner: "pier" } });
  });
});

describe("who ended up somewhere else", () => {
  const seat = (id: string, candidate: string) => ({ id, name: id, town: "dover", opinion: { candidate } });
  const start = (over: object = {}) => ({ type: "simulation_started", towns: ["dover"], agents: [seat("lin", "roads"), seat("mark", "debt"), seat("ana", "undecided"), seat("bo", "undecided")], ...over }) as unknown as SimulationEvent;
  const moves = (id: string, from: string, to: string, round: number) => ({
    type: "opinion_changed", agent_id: id, agent_name: id, town: "dover", old_opinion: { candidate: from }, new_opinion: { candidate: to, round_number: round },
  }) as unknown as SimulationEvent;
  const told = (events: SimulationEvent[]) => swingFromEvents(events, "undecided").map((s) => [s.agentId, s.from, s.to, s.round, s.kind]);

  it("is measured from where they began, not from the last place they stood", () => {
    expect(told([
      start(),
      // Away and back again: this one is where they were.
      moves("lin", "roads", "undecided", 2), moves("lin", "undecided", "roads", 5),
      // By way of the fence, and from one side to the other.
      moves("mark", "debt", "undecided", 3), moves("mark", "undecided", "roads", 6),
      moves("ana", "undecided", "debt", 4), moves("ana", "debt", "debt", 7),
      // Gave it up again before the end.
      moves("bo", "undecided", "roads", 1), moves("bo", "roads", "undecided", 8),
    ])).toEqual([["mark", "debt", "roads", 6, "switched"], ["ana", "undecided", "debt", 4, "decided"]]);
  });

  it("counts from the first morning in a run that was picked up again", () => {
    const again = start({ resumed_from_day: 2, agents: [seat("lin", "undecided"), seat("mark", "debt"), seat("ana", "undecided"), seat("bo", "undecided")] });
    expect(told([start(), moves("lin", "roads", "undecided", 2), again, moves("lin", "undecided", "roads", 5)])).toEqual([]);
  });
});
