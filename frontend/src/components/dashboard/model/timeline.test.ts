import { describe, expect, it } from "vitest";
import type { RunPlanEntry } from "../../../types/messages";
import { columnName, columnOf, columnsOf, columnTick, columnWhen } from "./timeline";

const beat = (round: number, day: number, over: Partial<RunPlanEntry> = {}): RunPlanEntry =>
  ({ round, phases: ["converse"], day, date: `2026-04-${15 + day}`, ...over }) as RunPlanEntry;

describe("columnsOf", () => {
  it("gives a campaign one column per day", () => {
    const columns = columnsOf([beat(0, 1), beat(1, 1, { label: "Debate night" }), beat(2, 2, { phases: ["vote"] })], [], 3);
    expect(columns.map((c) => [c.day, c.rounds, c.label, c.votes])).toEqual([[1, [0, 1], "Debate night", false], [2, [2], null, true]]);
    expect(columnName(columns[0])).toBe("Thursday, April 16");
    expect(columnWhen(columns[1])).toBe("On day two");
    expect(columnOf(columns, { day: 2, round: 0 })).toBe(1);
    expect(columnOf(columns, { day: null, round: 1 })).toBe(0);
    expect(columnOf(columns, { day: null, round: 9 })).toBe(-1);
  });

  it("gives a single day one column per hour, named by its clock", () => {
    const columns = columnsOf([], [{ round: 0, phases: ["seed"], clock: "07:30" }, { round: 1, phases: ["decide"], clock: "13:00" }], 2);
    expect(columns.map(columnName)).toEqual(["7:30 AM", "1 PM"]);
    expect(columns.map(columnTick)).toEqual(["7:30 AM", "1 PM"]);
    expect(columnWhen(columns[1])).toBe("By 1 PM");
    expect(columns[1].votes).toBe(true);
  });

  it("still counts when nobody wrote a plan", () => {
    expect(columnsOf([], [], 2).map(columnName)).toEqual(["Part 1", "Part 2"]);
  });
});
