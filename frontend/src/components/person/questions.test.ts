import { describe, expect, it } from "vitest";
import type { OpinionPoint } from "../../lib/attribution";
import type { AgentState } from "../../types/messages";
import { aboutConcern, aboutTie, questionsFor } from "./questions";

const person = (over: Partial<AgentState>): AgentState => ({
  id: "ada", name: "Ada Lind", town: "harbor", occupation: "Librarian", location: "Library", current_activity: "idle", initials: "AL", color: "",
  opinion: { candidate: "undecided", confidence: 30, reasoning: "", top_issues: [] }, ...over,
});
const LABELS: Record<string, string> = { yes: "Repair", no: "Replace", undecided: "Undecided" };
const point = (candidate: string, from: string | null) => ({ candidate, from }) as OpinionPoint;
const ask = (agent: AgentState, extra: Partial<Parameters<typeof questionsFor>[0]> = {}) =>
  questionsFor({ agent, undecidedId: "undecided", labelOf: (id) => LABELS[id], ...extra });

describe("questions for one person", () => {
  it("asks about a concern without its brackets or afterthoughts", () => {
    expect(aboutConcern("healthcare costs (no employer insurance, ACA marketplace)")).toBe("What worries you most about healthcare costs?");
    expect(aboutConcern("Engine 2 locked out of the posted bridge — eleven extra minutes to the Village"))
      .toBe("What worries you most about Engine 2 locked out of the posted bridge?");
    expect(aboutConcern("religious freedom")).toBe("How did you come to care about religious freedom?");
    expect(aboutConcern("whether anyone follows through")).toBe("What makes you wonder whether anyone follows through?");
    expect(aboutConcern("his rent, if Mr. Corbin's taxes go up")).toBe("What worries you most about your rent?");
    expect(aboutConcern("cost of living in Montclair")).toBe("What worries you most about the cost of living in Montclair?");
  });

  it("never reads a note about them back to them in the third person", () => {
    const asked = ask(person({ top_concerns: ["Route 9 pavement destroying his two delivery cars", "whether Tessa can afford to take over"] }));
    expect(asked.join(" ")).not.toMatch(/\bhis\b/);
    expect(asked[0]).toBe("What makes you wonder whether Tessa can afford to take over?");
  });

  it("asks about the nearest person they know, by the name people use", () => {
    const friend = person({ id: "peg", name: "Margaret \"Peggy\" O'Brien" });
    const agent = person({ relationships: { bo: "acquaintance", peg: "friend" } });
    const people = { ada: agent, peg: friend, bo: person({ id: "bo", name: "Bo" }) };
    expect(ask(agent, { people })).toContain("How did you and Peggy become friends?");
    expect(aboutTie({ id: "x", kind: "sparring partner" }, "Gordon")).toBe("What do you and Gordon argue about?");
  });

  it("asks about their last change of mind, whichever way it went", () => {
    const at = (candidate: string) => person({ opinion: { candidate, confidence: 60, reasoning: "", top_issues: [] } });
    expect(ask(at("yes"), { history: [point("undecided", null), point("yes", "undecided"), point("yes", "yes")] })).toContain("What brought you around to Repair?");
    expect(ask(at("undecided"), { history: [point("yes", null), point("undecided", "yes")] })).toContain("What gave you doubts about Repair?");
    expect(ask(at("no"), { history: [point("yes", null), point("no", "yes")] })).toContain("What made you leave Repair for Replace?");
    expect(ask(at("yes"))).toContain("What do you see in Repair?");
    expect(ask(at("undecided"))).toContain("What would help you decide?");
  });

  it("always has something to ask, never the same thing twice", () => {
    const bare = ask(person({}));
    expect(bare.length).toBeGreaterThanOrEqual(3);
    expect(new Set(bare).size).toBe(bare.length);
  });
});
