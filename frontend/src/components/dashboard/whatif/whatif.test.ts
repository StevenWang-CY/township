import { describe, expect, it } from "vitest";
import type { SimulationEvent } from "../../../types/messages";
import { byFeeling, firstToHear, Reader } from "./happenings";
import { standTogether } from "./stand";
import { effectOn, tookIt } from "./words";

const opinion = (candidate: string) => ({ candidate, confidence: 50, reasoning: "", top_issues: [] });
const reaction = (agent_id: string, headline: string, emotional_response: string, impact_on_vote: string, reasoning = "Well.") =>
  ({ agent_id, agent_name: agent_id, town: "dover", headline, event: "", emotional_response, impact_on_vote, reasoning });
const event = (e: unknown) => e as SimulationEvent;
const changed = (agent_id: string, from: string, to: string, more: object) =>
  event({ type: "opinion_changed", agent_id, agent_name: agent_id, town: "dover", old_opinion: opinion(from), new_opinion: opinion(to), ...more });

const START = event({ type: "simulation_started", towns: ["dover"], agents: [["tom", "undecided"], ["ana", "mejia"], ["ben", "hathaway"]].map(([id, c]) => ({ id, name: id, town: "dover", opinion: opinion(c) })) });
const DAY = event({ type: "round_started", round: 4, town: "dover", total_rounds: 9, day: 2, date: "2026-03-28" });
const news = (town: string) => event({ type: "news_injected", headline: "Subsidies at risk", description: "A bill.", round: 4, news_id: "aca", towns: [town] });

function read(events: SimulationEvent[]): Reader {
  const reader = new Reader("undecided");
  events.forEach((e, i) => reader.read(e, i));
  return reader;
}

describe("Reader", () => {
  const { list } = read([
    START, DAY, news("dover"), news("montclair"),
    event({ type: "news_reaction", reaction: reaction("ana", "Subsidies at risk", "angry", "strengthens_current") }),
    event({ type: "news_reaction", reaction: reaction("ben", "Subsidies at risk", "anxious", "weakens_current") }),
    changed("ben", "hathaway", "undecided", { influences: [{ kind: "news", ref: "news:aca", direction: "away", weight: 0.4, note: "It strips my sister's plan." }] }),
    changed("tom", "undecided", "mejia", { influences: [{ kind: "news", ref: "news:aca", direction: "away", weight: 0.4, note: "Subsidies at risk → hathaway on taxes" }] }),
  ]);

  it("tells one headline once, however many towns heard it", () => {
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ id: "aca", kind: "news", day: 2, round: 4, at: 2, towns: ["dover", "montclair"] });
  });

  it("notes where people stood when it reached them", () => {
    expect(list[0].takes.map((t) => [t.agentId, t.stance])).toEqual([["ana", "mejia"], ["ben", "hathaway"]]);
  });

  it("counts whoever gave it as a reason, and not the pushes that failed", () => {
    expect(list[0].moved).toEqual([{ agentId: "ben", from: "hathaway", to: "undecided", note: "It strips my sister's plan." }]);
  });

  it("follows a question put to a live town from the asking to the answers", () => {
    const events = [START, event({ type: "god_view_injection", variable: "god_view", description: "The bridge closes." })];
    const reader = read(events);
    expect(reader.list[0]).toMatchObject({ kind: "asked", headline: "The bridge closes.", waiting: true, takes: [] });
    const before = reader.list;
    reader.read(changed("ben", "hathaway", "undecided", { trigger: { kind: "god_view" } }), 2);
    reader.read(event({ type: "gods_view_result", prompt: "The bridge closes.", reactions: [reaction("ben", "", "anxious", "changes_mind")] }), 3);
    expect(reader.list[0]).toMatchObject({ waiting: false, moved: [{ agentId: "ben", to: "undecided" }] });
    // Ben had made up his mind when he heard, whatever he did next.
    expect(reader.list[0].takes[0].stance).toBe("hathaway");
    expect(before[0].waiting).toBe(true);
  });
});

describe("a run picked up where it stopped", () => {
  const begun = event({ ...START, run_id: "r1" });
  const again = (run_id: string) => event({ ...START, run_id, resumed_from_day: 2 });

  it("keeps the headlines of its first days, and another run's go", () => {
    expect(read([begun, DAY, news("dover"), again("r1")]).list).toHaveLength(1);
    expect(read([begun, DAY, news("dover"), again("r2")]).list).toHaveLength(0);
  });
});

describe("a run whose beginning is forgotten", () => {
  const late = (events: SimulationEvent[]) => {
    const reader = new Reader("undecided", new Map([["ana", "mejia"]]));
    events.forEach((e, i) => reader.read(e, 400 + i));
    return reader.list;
  };
  it("starts from where people stood then, not from nowhere", () => {
    const list = late([news("dover"), event({ type: "news_reaction", reaction: reaction("ana", "Subsidies at risk", "angry", "no_effect") })]);
    expect(list[0].takes[0].stance).toBe("mejia");
  });
  it("still hears the answers to a question it did not see asked", () => {
    const list = late([event({ type: "gods_view_result", prompt: "The bridge closes.", reactions: [reaction("ana", "", "anxious", "no_effect")] })]);
    expect(list[0]).toMatchObject({ kind: "asked", headline: "The bridge closes.", waiting: false, takes: [{ stance: "mejia" }] });
  });
});

describe("in words", () => {
  const take = (agentId: string, feeling: string, effect: string, stance = "mejia") => ({ agentId, town: "dover", feeling, effect, said: "Well.", stance });
  const say = (takes: ReturnType<typeof take>[]) => tookIt(takes, byFeeling(takes), "undecided");

  it("sums up a headline in three sentences", () => {
    expect(say([take("a", "angry", "strengthens_current"), take("b", "angry", "strengthens_current"), take("c", "anxious", "weakens_current")]))
      .toBe("Three people said what they made of it. Two were angry and one anxious. Two came away surer of their choice and one less sure.");
    expect(say([take("a", "indifferent", "no_effect"), take("b", "indifferent", "no_effect")]))
      .toBe("Two people said what they made of it. Both were indifferent. It moved nobody.");
    expect(say([take("a", "angry", "changes_mind"), take("b", "anxious", "changes_mind")]))
      .toBe("Two people said what they made of it. One was angry and one anxious. Two said it changed their minds.");
  });

  it("does not call somebody without a choice surer of it", () => {
    expect(say([take("a", "anxious", "strengthens_current", "undecided")])).toBe("One person said what they made of it. They were anxious. It moved nobody.");
    expect(effectOn(take("a", "anxious", "strengthens_current", "undecided"), "undecided")).toBe("It gave them something to weigh.");
  });

  it("lets whoever it moved speak first", () => {
    const takes = [take("a", "angry", "strengthens_current"), take("b", "anxious", "weakens_current"), take("c", "hopeful", "no_effect")];
    expect(firstToHear({ takes, moved: [] })).toBe("b");
    expect(firstToHear({ takes, moved: [{ agentId: "c", from: "x", to: "y", note: null }] })).toBe("c");
    expect(firstToHear({ takes: [], moved: [] })).toBeNull();
  });
});

describe("standTogether", () => {
  it("stands nobody directly behind anybody, and keeps to the room there is", () => {
    for (const [people, most] of [[1, 20], [3, 20], [9, 20], [17, 8], [55, 9], [84, 16]]) {
      const { places, width, rows } = standTogether(people, most, 40, 24);
      expect(places).toHaveLength(people);
      expect(width).toBeLessThanOrEqual((most + 1) * 40);
      expect(new Set(places.map((p) => `${p.x},${p.y}`)).size).toBe(people);
      for (const p of places) {
        expect(p.x).toBeGreaterThan(0);
        expect(p.x).toBeLessThan(width);
        expect(places.some((q) => q.y === p.y + 24 && q.x === p.x)).toBe(false);
      }
      expect(places.filter((p) => p.y === (rows - 1) * 24).length).toBeGreaterThanOrEqual(Math.min(people, 1));
    }
  });
});
