import { describe, expect, it } from "vitest";
import { dayOf, worthKeeping } from "./journalPages";

const now = new Date(2026, 3, 14, 9, 30);
const at = (y: number, m: number, d: number, h = 22) => new Date(y, m, d, h).toISOString();

describe("the days of a journal", () => {
  it("counts days by midnight, not by hours", () => {
    expect(dayOf(at(2026, 3, 14, 0), now)).toBe("Today");
    expect(dayOf(at(2026, 3, 13, 23), now)).toBe("Yesterday");
    expect(dayOf(at(2026, 3, 11), now)).toBe("Saturday, April 11");
    expect(dayOf(at(2025, 11, 30), now)).toBe("Tuesday, December 30, 2025");
    expect(dayOf("not a date", now)).toBe("Some time ago");
  });
});

describe("the words worth keeping", () => {
  const line = (role: "user" | "agent", content: string) => ({ role, content });

  it("keeps a question with the part of the answer that answers it, word for word", () => {
    const kept = worthKeeping([
      line("user", "Nice day, isn't it?"),
      line("agent", "It is."),
      line("user", "How did you and Carlos become friends?"),
      line("agent", "Friends? *(laughs)* He fixed my gate in '09 and wouldn't take a dime. So I ate at his place every Friday since. The weather was better then, I'll tell you that much, and the street was quieter, and nobody honked at you for crossing it slowly with a bag of groceries in each hand."),
    ]);
    expect(kept?.yours).toBe("How did you and Carlos become friends?");
    expect(kept?.theirs).toContain("He fixed my gate in ’09 and wouldn’t take a dime.");
    expect(kept?.theirs).not.toContain("laughs");
  });

  it("keeps your line when nobody answered, and nothing when nothing was said", () => {
    expect(worthKeeping([line("user", "Hello?")])).toEqual({ yours: "Hello?", theirs: null });
    expect(worthKeeping([])).toBeNull();
  });
});
