import { describe, expect, it } from "vitest";
import type { SimulationEvent } from "../../types/messages";
import type { TalkStep, TownStory } from "../../lib/story/types";
import { castOf } from "../../lib/story/narrate";
import { Telling, linesHeard, onStage, toldFromStory, type Told } from "./telling";

const cast = castOf({
  roster: ["ana", "ben", "zoe", "yan"].map((id) => ({ id, name: id[0].toUpperCase() + id.slice(1), town: "dover" })),
  options: [{ id: "yes", label: "Yes" }], undecidedId: "undecided",
});
const ctx = { town: "dover", name: "Dover", undecidedId: "undecided", cast, known: (id: string) => id !== "yan" && id !== "zoe" };
const opinion = (candidate: string) => ({ candidate, confidence: 60, reasoning: "", top_issues: [] });
const state = (events: unknown[]) => ({ events: events as SimulationEvent[], eventHistoryStart: 0, opinionHistory: {} });

describe("a town nobody has cut", () => {
  const events = [
    { type: "round_started", round: 1, town: "dover", total_rounds: 3, day: 4 },
    { type: "conversation_started", conversation: { id: "c1", participants: ["ana", "ben"], participant_names: ["Ana", "Ben"], location: "Library", topic: "The rent", town: "dover" } },
    { type: "conversation_started", conversation: { id: "c2", participants: ["zoe", "yan"], participant_names: ["Zoe", "Yan"], location: "Park", topic: "Taxes", town: "montclair" } },
    { type: "agent_speech", agent_id: "ana", agent_name: "Ana", town: "dover", text: "It went up again.", location: "Library" },
    { type: "agent_speech", agent_id: "zoe", agent_name: "Zoe", town: "montclair", text: "Elsewhere.", location: "Park" },
    { type: "opinion_changed", agent_id: "ben", agent_name: "Ben", town: "dover", old_opinion: opinion("undecided"), new_opinion: opinion("yes"), influences: [{ kind: "conversation", ref: "conv:c1", agent_id: "ana", direction: "toward", weight: 0.6, note: "The rent went up" }] },
    { type: "opinion_changed", agent_id: "ana", agent_name: "Ana", town: "dover", old_opinion: opinion("yes"), new_opinion: opinion("yes") },
    { type: "news_injected", headline: "Bridge closes", description: "", round: 1 },
    { type: "news_injected", headline: "Bridge closes", description: "", round: 1 },
  ];
  const told = new Telling(ctx).read(state(events));

  it("tells this town's talks, changes and news, once each and in order", () => {
    expect(told.map((t) => t.scene.kind)).toEqual(["talk", "turn", "news"]);
    expect(told.every((t) => t.day === 4)).toBe(true);
    expect(told.map((t) => t.scene.title)).toEqual(["Ana and Ben on the rent", "Ben leaned toward Yes", expect.stringMatching(/Dover/)]);
  });

  it("gives each line to the conversation it was said in", () => {
    const talk = told[0].scene as TalkStep;
    expect(talk.lines.map((l) => [l.agentId, l.pages[0]])).toEqual([["ana", "It went up again."]]);
  });

  it("carries the recorded cause of a change, and leaves a mere tick out", () => {
    const turn = told[1].scene;
    expect(turn.kind === "turn" && turn.because).toMatchObject([{ kind: "talk", agentId: "ana", talkId: "c1", note: "The rent went up" }]);
  });

  it("puts the engine's shorthand into words, and names nobody twice", () => {
    const reasons = (ctxMore: object, influences: object[]) => {
      const change = { ...events[5], influences: influences.map((i) => ({ kind: "conversation", ref: "conv:c1", agent_id: "ana", direction: "toward", weight: 0.6, ...i })) };
      const scene = new Telling({ ...ctx, ...ctxMore }).read(state([...events.slice(0, 5), { type: "news_injected", headline: "Bridge closes for good", description: "", round: 1 }, change])).at(-1)?.scene;
      return scene?.kind === "turn" ? scene.because.map((c) => c.note) : [];
    };
    const talk = [{ note: "Ana made the case for yes on rent" }];
    expect(reasons({}, talk)).toEqual(["Made the case for Yes."]);
    expect(reasons({ issue: () => "the cost of rent" }, talk)).toEqual(["Talked about the cost of rent, and made the case for Yes."]);
    expect(reasons({ filedAs: () => "Ana" }, [{ note: "Ana: Cap the rent" }])).toEqual(["Cap the rent"]);
    expect(reasons({}, [{ kind: "news", ref: "news:b", agent_id: null, note: "Bridge closes → yes on roads" }])).toEqual(["Bridge closes for good"]);
  });
});

describe("a run in the new engine's own words", () => {
  const start = { type: "conversation_started", conversation: { id: "c1", participants: ["ana", "ben"], participant_names: ["Ana", "Ben"], location: "Library", topic: "housing", town: "dover", why: { kind: "answer", text: "Ana owed Ben an answer." }, matter: { issue: "housing", issue_label: "Housing", label: "the rent cap", argument_id: "yes.cap" } } };
  const line = { type: "agent_speech", agent_id: "ana", agent_name: "Ana", town: "dover", text: "I looked it up.", location: "Library", conversation_id: "c1" };
  const end = { type: "conversation_ended", conversation_id: "c1", summary: "Ana came back to Ben with an answer.", town: "dover" };

  it("says why they met and how it went, as the record puts it", () => {
    const telling = new Telling(ctx);
    const [first] = telling.read(state([start, line]));
    expect(first.scene).toMatchObject({ title: "Ana owed Ben an answer", topic: "the rent cap" });
    expect(first.scene).not.toHaveProperty("after");
    const [whole] = telling.read(state([start, line, end]));
    expect(whole.scene).toMatchObject({ after: "Ana came back to Ben with an answer.", lines: [{ pages: ["I looked it up."] }] });
  });

  it("leaves small talk between neighbors to the street", () => {
    const small = { ...start, conversation: { ...start.conversation, id: "c9", participants: ["yan", "zoe"] } };
    const votes = ["yan", "ana"].map((id) => ({ type: "ballot_cast", agent_id: id, agent_name: id, town: "dover", option: "yes", confidence: 60, reason: "", round: 1 }));
    expect(new Telling(ctx).read(state([small, ...votes])).map((t) => t.scene.title)).toEqual(["Ana voted."]);
  });

  it("reads each event once, tells when there is more, and starts over with a new run", () => {
    const telling = new Telling(ctx);
    const one = telling.read(state([start]));
    expect(telling.read(state([start]))).toBe(one);
    const two = telling.read(state([start, line]));
    expect(two).not.toBe(one);
    expect(two[0]).toBe(one[0]);
    expect(telling.read({ ...state([start]), eventHistoryStart: 40 })).toHaveLength(1);
    expect(telling.read(state([]))).toEqual([]);
  });
});

describe("a live town and its stage", () => {
  const scene = (key: string, kind: "talk" | "turn", id = key) => ({ key, day: 1, scene: { kind, id } }) as unknown as Told;
  const told = [scene("ta", "talk", "a"), scene("tb", "talk", "b"), scene("tc", "talk", "c"), scene("o9", "turn")];

  it("tells the talk that is being heard, not the last one to begin", () => {
    expect(onStage(told, { id: "a", over: false })).toEqual({ key: "ta", on: true });
    expect(onStage(told.slice(0, 3), { id: "b", over: true })).toEqual({ key: "tb", on: false });
  });

  it("turns to what came of it once it is over", () => {
    expect(onStage(told, { id: "a", over: true })).toEqual({ key: "o9", on: false });
  });

  it("leaves the page alone when the stage is empty, or in another town", () => {
    expect(onStage(told, null)).toBeNull();
    expect(onStage(told, { id: "elsewhere", over: false })).toBeNull();
  });
});

describe("a cut recording", () => {
  const talk: TalkStep = {
    kind: "talk", from: 2, to: 6, ms: 9000, id: "c", people: ["a", "b"], place: "Park", topic: "rent", title: "A talk", lead: 3000, before: 0,
    lines: [{ at: 3, agentId: "a", pages: ["One."], ms: 2000, tone: "neutral" }, { at: 4, agentId: "b", pages: ["Two."], ms: 2000, tone: "neutral" }],
  };
  const story = {
    version: 1, scenario: "s", feed: "f", town: "dover", events: 12, premise: "", leads: [], river: [], ms: 0,
    days: [{ day: 1, date: null, at: 0, title: "One" }, { day: 2, date: null, at: 7, title: "Two" }],
    steps: [
      { kind: "card", from: 0, to: 2, ms: 1000, day: 1, title: "One" }, talk, { kind: "pass", from: 6, to: 7, ms: 500 },
      { kind: "card", from: 7, to: 9, ms: 1000, day: 2, title: "Two" }, { ...talk, from: 9, to: 12 },
    ],
  } as TownStory;

  it("keeps the scenes, their step and their day", () => {
    expect(toldFromStory(story).map((t) => [t.index, t.day])).toEqual([[1, 1], [4, 2]]);
  });

  it("knows how much of a talk has been heard", () => {
    expect([0, 2999, 3000, 4999, 5000, 9000].map((t) => linesHeard(talk, t))).toEqual([0, 0, 1, 1, 2, 2]);
  });
});
