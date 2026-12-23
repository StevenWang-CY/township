import { describe, expect, it } from "vitest";
import type { RunPlanEntry } from "../../types/messages";
import { partOf, programmeWords } from "./programme";

const beat = (clock: string, phases: string[], more: Partial<RunPlanEntry> = {}) => ({ round: 0, clock, phases, ...more }) as RunPlanEntry;

describe("the day's programme", () => {
  it("tells the parts of an ordinary day apart", () => {
    const day = [beat("07:30", ["converse"], { beat: "morning" }), beat("12:30", ["converse"], { beat: "midday" }), beat("18:30", ["converse", "opinion"], { beat: "evening" })];
    expect(day.map(programmeWords)).toEqual(["Neighbors meet on the way out", "Talk over lunch", "Talk on the way home, then time to think"]);
    expect(programmeWords(beat("18:00", ["reflect"], { beat: "evening" }))).toBe("A quiet evening to think it over");
  });

  it("says what election day holds instead of naming it four times", () => {
    const label = "Election day";
    const day = [beat("07:00", ["vote"], { beat: "early", label }), beat("12:30", ["converse", "vote"], { beat: "midday", label }), beat("18:30", ["vote"], { beat: "evening", label }), beat("21:00", ["results"], { beat: "night", label })];
    expect(day.map(programmeWords)).toEqual(["The polls open", "Voting, and talk outside the polls", "The last hours to vote", "The count"]);
  });

  it("keeps an event's own name, and reads the clock when a beat has none", () => {
    expect(programmeWords(beat("09:00", ["converse"], { label: "Saturday market in Dover" }))).toBe("Saturday market in Dover");
    expect(partOf(beat("16:00", []))).toBe("afternoon");
    expect(programmeWords(beat("08:00", ["seed"]))).toBe("The day starts");
  });
});
