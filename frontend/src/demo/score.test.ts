import { describe, expect, it } from "vitest";
import type { SimulationEvent } from "../types/messages";
import type { StoryStep, TownStory } from "../lib/story/types";
import { ballotGate, Score, voterAt } from "./score";

const steps: StoryStep[] = [
  { kind: "card", from: 0, to: 6, ms: 3000, day: 0, title: "Friday, March 27" },
  { kind: "pass", from: 6, to: 206, ms: 5000 },
  {
    kind: "talk", from: 206, to: 240, ms: 14_000, id: "c1", people: ["a", "b"], place: "Station", topic: "rent", title: "A tells B",
    setup: "They had known each other for years.", after: "B walked home the long way.", lead: 3000, before: 0,
    lines: [
      { at: 210, agentId: "a", pages: ["One."], ms: 4000, tone: "neutral" },
      { at: 222, agentId: "b", pages: ["Two."], ms: 5000, tone: "neutral", key: true },
    ],
  },
  { kind: "turn", from: 240, to: 250, ms: 8000, at: 244, agentId: "b", was: "x", now: "y", title: "B changes", setup: "Why.", after: "What.", because: [] },
];
const story: TownStory = {
  version: 1, scenario: "s", feed: "f", town: "t", events: 250, premise: "", leads: [], days: [], steps, river: [], ms: 30_000,
};

describe("a story's score", () => {
  const score = Score.of(story);

  it("applies every event exactly once, in order, by the end", () => {
    let last = 0;
    for (let t = 0; t <= score.ms; t += 7) {
      const p = score.positionAt(t);
      expect(p).toBeGreaterThanOrEqual(last);
      last = p;
    }
    expect(score.positionAt(score.ms)).toBe(250);
  });

  it("puts each line on screen at its own moment and nothing of it before", () => {
    const first = 3000 + 5000 + 3000;
    expect(score.positionAt(first - 1)).toBeLessThanOrEqual(210);
    expect(score.positionAt(first)).toBe(211);
    expect(score.positionAt(first + 4000)).toBe(223);
  });

  it("holds the first line at a gate until people have arrived", () => {
    expect(score.gateBetween(8000, 10_900)).toBeNull();
    expect(score.gateBetween(10_000, 11_100)).toEqual({ t: 11_000, id: "c1" });
  });

  it("holds a ballot until the voter is at the box, and nobody else's scene", () => {
    const voting = (over: Partial<Extract<StoryStep, { kind: "vote" }>>): StoryStep =>
      ({ kind: "vote", from: 0, to: 2, ms: 5000, agentId: "tom", eligible: true, title: "Tom voted.", ...over });
    const scoreOf = (step: StoryStep) => Score.of({ ...story, events: 2, steps: [step], ms: 5000 });
    expect(scoreOf(voting({})).gateBetween(0, 5000)).toEqual({ t: 2000, id: ballotGate("tom") });
    // Whoever comes in before the paper drops finds him on his way.
    expect([0, 1500, 2000].map((t) => scoreOf(voting({ from: 1 })).positionAt(t) === 2)).toEqual([false, false, true]);
    expect(voterAt(ballotGate("tom"))).toBe("tom");
    expect(voterAt("conv-1")).toBeNull();
    expect(scoreOf(voting({ eligible: false })).gateBetween(0, 5000)).toBeNull();
    expect(scoreOf(voting({ absent: true })).gateBetween(0, 5000)).toBeNull();
  });

  it("tells the cause before the change, then what came of it", () => {
    const start = 22_000;
    expect(score.captionAt(start + 500)?.text).toBe("Why.");
    expect(score.positionAt(start + 3000)).toBeLessThanOrEqual(244);
    expect(score.positionAt(start + 3400)).toBe(245);
    expect(score.captionAt(start + 6000)?.text).toBe("What.");
  });

  it("finds its place again from a position alone", () => {
    for (const position of [0, 1, 100, 211, 223, 245, 250]) {
      expect(score.positionAt(score.timeAt(position))).toBeGreaterThanOrEqual(position);
    }
    expect(score.stepOf(212)?.step.kind).toBe("talk");
    expect(score.lineAt(222)?.last).toBe(true);
  });

  it("falls back to each event's own pace without a story", () => {
    const events = [{ type: "round_started" }, { type: "agent_speech" }, { type: "agent_moved" }] as unknown as SimulationEvent[];
    const plain = Score.plain(events);
    expect(plain.positionAt(0)).toBe(1);
    expect(plain.positionAt(1000)).toBe(2);
    expect(plain.positionAt(2500)).toBe(3);
    expect(plain.captionAt(10)).toBeNull();
  });
});
