import { describe, expect, it } from "vitest";
import type { Conversation } from "../../../types/messages";
import { issueOf, subjectsOf, type Issue } from "./talk";

const ISSUES: Issue[] = [
  { id: "healthcare", label: "Healthcare", keywords: ["insurance", "premium", "aca"] },
  { id: "transit", label: "Transit", keywords: ["train", "bus"] },
];
const talk = (topic: string, ...participants: string[]) => ({ topic, participants }) as unknown as Conversation;

describe("issueOf", () => {
  it("gives a subject to the issue with the most to say about it", () => {
    expect(issueOf("the bus to the insurance office", ISSUES)).toBe("healthcare");
    expect(issueOf("the late train", ISSUES)).toBe("transit");
    expect(issueOf("the weather", ISSUES)).toBeNull();
  });
});

describe("subjectsOf", () => {
  const talks = [talk("Insurance costs (no plan)", "tom", "ana"), talk("insurance costs", "tom", "ben"), talk("the late train", "eli", "ana"), talk("the weather", "tom", "eli")];

  it("gathers subjects under the scenario's issues, the rest last", () => {
    const rows = subjectsOf(talks, [], ISSUES);
    expect(rows.map((r) => [r.label, r.talks])).toEqual([["Healthcare", 2], ["Transit", 1], ["Everything else", 1]]);
    expect(rows[0].loudest).toEqual({ id: "tom", talks: 2 });
  });

  it("goes by the issue the record names before the words of its title", () => {
    const matter = { issue: "healthcare", issue_label: "Healthcare", label: "Twenty-eight hundred a month", argument_id: "a" };
    const named = [{ ...talk("Twenty-eight hundred a month", "tom", "ana"), matter }, { ...talk("The bus is late", "eli", "ana"), matter: { ...matter, issue: "gone" } }];
    expect(subjectsOf(named, [], ISSUES).map((r) => [r.label, r.phrases])).toEqual([["Healthcare", ["Twenty-eight hundred a month"]], ["Transit", ["The bus is late"]]]);
  });

  it("lets each subject stand for itself without them", () => {
    expect(subjectsOf(talks, [], []).map((r) => [r.label.toLowerCase(), r.talks])).toEqual([["insurance costs", 2], ["the late train", 1], ["the weather", 1]]);
    expect(subjectsOf(talks, [], [], 2)).toHaveLength(2);
  });
});
