import { describe, expect, it } from "vitest";
import type { SimulationEvent } from "../../../types/messages";
import { readRecap } from "./Recap";
import { readBack } from "./usePastRun";

describe("readRecap", () => {
  it("finds the title and the paragraphs, without the notice the page ends with", () => {
    expect(readRecap("# In this run, the four towns split evenly\n\n> **A simulation,**\n> not a poll.\n\nIt began\nquietly.\n")).toEqual({
      title: "In this run, the four towns split evenly", paragraphs: ["It began quietly."],
    });
  });
  it("leaves the figures to the table", () => {
    expect(readRecap("# A\n\nIt began.\n\nThe count, town by town. Dover: Mejia 14 and Hathaway 2.").paragraphs).toEqual(["It began."]);
    expect(readRecap("# A\n\nThe count of days was low.").paragraphs).toHaveLength(1);
  });
  it("leaves out a title that reads like a poll", () => {
    expect(readRecap("# Somebody Leads at 59.5%\n\nIt began.")).toEqual({ title: null, paragraphs: ["It began."] });
    expect(readRecap("")).toEqual({ title: null, paragraphs: [] });
  });
});

describe("reading a run back from its record", () => {
  const agent = (id: string) => ({ id, name: id, town: "harbor", occupation: "", location: "Pier" });
  const record = [
    { type: "simulation_started", agents: [agent("ana"), agent("ben")], towns: ["harbor"], preset: "campaign", run_id: "r1", plan: [{ round: 0, phases: ["seed"], day: 0, date: "2026-03-27" }] },
    { type: "opinion_changed", agent_id: "ana", town: "harbor", round: 0, old_opinion: null, new_opinion: { candidate: "x", confidence: 60, reasoning: "Because." } },
    ...Array.from({ length: 1500 }, (_, i) => ({ type: "world_clock_tick", hour: i % 24, minute: 0 })),
    { type: "simulation_ended", summary: { towns: {} } },
  ] as unknown as SimulationEvent[];

  it("ends where the run ended, however long the record", async () => {
    const state = await readBack(record);
    expect(state?.eventCursor).toBe(record.length);
    expect(Object.keys(state?.agentRoster ?? {})).toEqual(["ana", "ben"]);
    expect(state?.opinionHistory.ana?.[0]?.candidate).toBe("x");
    expect(state?.finalSummary).not.toBeNull();
    expect(state?.simulationRunning).toBe(false);
  });
  it("stops as soon as nobody wants it", async () => {
    let asked = 0;
    expect(await readBack(record, () => ++asked < 2)).toBeNull();
    expect(asked).toBe(2);
  });
});
