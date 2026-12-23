import { describe, expect, it } from "vitest";
import { todayWords, voteWords, whenWas } from "./when";

const now = { day: 9, date: "2026-04-04", beat: "evening" };

describe("when", () => {
  it("speaks from where the replay stands", () => {
    expect(whenWas(now, now)).toBe("This evening");
    expect(whenWas({ day: 9, date: "2026-04-04", beat: "midday" }, now)).toBe("At midday");
    expect(whenWas({ day: 8, date: "2026-04-03", beat: "morning" }, now)).toBe("Yesterday morning");
    expect(whenWas({ day: 7, date: "2026-04-02", beat: "evening" }, now)).toBe("Thursday evening");
    expect(whenWas({ day: 1, date: "2026-03-27", beat: "evening" }, now)).toBe("March 27");
    expect(whenWas({ day: 9, date: "2026-04-04" }, now)).toBe("Today");
  });

  it("says nothing about days a recording does not have", () => {
    expect(whenWas({ beat: "evening" }, now)).toBeNull();
    expect(whenWas(now, null)).toBeNull();
    expect(todayWords(null, { hour: 19, minute: 5 })).toBe("7:05 PM");
    expect(voteWords(null, "2026-04-16")).toBeNull();
  });

  it("dates the map and counts to the vote", () => {
    expect(todayWords(now, { hour: 18, minute: 0 })).toBe("Saturday evening, April\u00a04");
    expect(todayWords({ date: "2026-04-06", beat: "midday" }, { hour: 12, minute: 30 })).toBe("Monday at midday, April\u00a06");
    const until = (date: string) => voteWords(date, "2026-04-16");
    expect(["2026-04-06", "2026-03-31", "2026-04-15", "2026-04-16", "2026-04-17"].map(until)).toEqual([
      "ten days before the vote", "16 days before the vote", "the day before the vote", "the day of the vote", "the morning after the vote",
    ]);
  });
});
