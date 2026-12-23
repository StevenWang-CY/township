import { describe, expect, it } from "vitest";
import { initialState, replayReducer, type WsState } from "../../hooks/useWebSocket";
import type { TownStory } from "../../lib/story/types";
import type { AgentState, SimulationEvent } from "../../types/messages";
import { keeper, leanInWords, leanOf, momentsOf, type MomentInput } from "./moments";

const LABELS: Record<string, string> = { yes: "Yes", no: "No", undecided: "Undecided" };
const opinion = (candidate: string, confidence = 60) => ({ candidate, confidence, reasoning: "", top_issues: [] });

function resident(id: string, town: string, candidate = "undecided", tier: AgentState["tier"] = "voice"): AgentState {
  return {
    id, name: `${id[0].toUpperCase()}${id.slice(1)} ${id.slice(0, 1).toUpperCase()}ell`, town, home_town: town, tier, occupation: "", opinion: opinion(candidate, 40),
    location: "", current_activity: "", initials: "", color: "",
  };
}

const people = [
  resident("ana", "dover"), resident("ben", "dover", "yes"), resident("cho", "dover", "no"), resident("dov", "dover", "no", "neighbor"),
  resident("eve", "randolph", "yes"),
];
const round = (n: number, day: number, beat: string) => ({ round: n, day, date: `2026-04-0${day}`, beat, label: "", weekday: "" });
const plan = [round(1, 1, "morning"), round(2, 1, "evening"), round(3, 2, "evening")];

const started = { type: "simulation_started", agents: people, towns: ["dover", "randolph"], run_plan: plan } as unknown as SimulationEvent;
const begins = (n: number, town = "dover") => ({ type: "round_started", town, total_rounds: 3, ...plan[n - 1] }) as unknown as SimulationEvent;
const talk = (id: string, who: string[], topic: string, n: number, type = "conversation_started") => ({
  type,
  ...(type === "conversation_started"
    ? { conversation: { id, participants: who, participant_names: who, town: "dover", location: "Public Library", topic, summary: "", round: n, timestamp: "" } }
    : { conversation_id: id, town: "dover", summary: "They talked.", participants: who }),
}) as unknown as SimulationEvent;
const turns = (id: string, from: string, to: string, more: object = {}) => ({
  type: "opinion_changed", agent_id: id, agent_name: id, town: "dover", old_opinion: opinion(from), new_opinion: opinion(to), ...more,
}) as unknown as SimulationEvent;

const after = (...events: SimulationEvent[]): WsState => events.reduce((s, e) => replayReducer(s, { type: "EVENT", payload: e }), initialState);

function told(state: WsState, stories?: MomentInput["stories"]) {
  return momentsOf({
    state, residents: Object.values(state.agents), towns: [{ id: "dover", name: "Dover" }, { id: "randolph", name: "Randolph" }], stories,
    plan: (n) => plan.find((p) => p.round === n), today: state.calendar,
    stanceIds: ["yes", "no", "undecided"], undecidedId: "undecided", labelOf: (id) => LABELS[id],
  });
}

describe("a town nobody has cut", () => {
  const talking = after(started, begins(1), talk("c1", ["ana", "ben"], "property taxes", 1));

  it("letters who is talking, and about what", () => {
    const { dover, randolph } = told(talking);
    expect(dover.now?.who).toBe("Ana and Ben");
    expect(dover.now?.what).toMatch(/property taxes/i);
    expect(dover.people).toEqual(["ana", "ben"]);
    expect(dover.live).toBe(true);
    expect(randolph).toMatchObject({ now: null, live: false, last: null });
  });

  it("counts the people who live there by where they stand", () => {
    const { dover, randolph } = told(talking);
    expect(dover.residents).toBe(4);
    expect(dover.lean).toEqual([{ id: "yes", count: 1 }, { id: "no", count: 2 }, { id: "undecided", count: 1 }]);
    expect(randolph.lean.map((l) => l.count)).toEqual([1, 0, 0]);
  });

  it("puts the written residents on the postcard, and says who else is in it", () => {
    const { dover } = told(talking);
    expect(dover.faces.map((f) => [f.name, f.stance])).toEqual([["Ana", "undecided"], ["Ben", "yes"], ["Cho", "no"]]);
    expect(dover.premise).toBe("Ana, Ben, Cho and one neighbor are making up their minds.");
  });

  it("tells a change of mind with the one cause the record names", () => {
    const cited = { trigger: { kind: "conversation", partner_ids: ["ben"] }, influences: [{ kind: "conversation", ref: "conv:c1", agent_id: "ben", direction: "toward", weight: 0.8, note: "" }] };
    const state = after(started, begins(1), talk("c1", ["ana", "ben"], "property taxes", 1), talk("c1", ["ana", "ben"], "", 1, "conversation_ended"), turns("ana", "undecided", "yes", cited));
    expect(told(state).dover.last).toEqual({ text: "Ana leaned toward Yes after talking with Ben.", when: "This morning" });
    const later = [begins(2), begins(3)].reduce((s, e) => replayReducer(s, { type: "EVENT", payload: e }), state);
    expect(told(later).dover.last?.when).toBe("Yesterday morning");
  });

  it("tells the last talk, where it was first, and ends the sentence once", () => {
    const over = (topic: string) => after(started, begins(1), talk("c1", ["ana", "ben"], topic, 1), talk("c1", ["ana", "ben"], "", 1, "conversation_ended"));
    expect(told(over("rent")).dover.last).toEqual({ text: "At the library, Ana and Ben talked about rent.", when: "This morning" });
    expect(told(over("Ben Jr.")).dover.last?.text).toBe("At the library, Ana and Ben talked about Ben Jr.");
  });

  it("does not call more of the same a change", () => {
    expect(told(after(started, begins(1), turns("ben", "yes", "yes"))).dover.last).toBeNull();
  });
});

describe("a town with a cut", () => {
  const talkStep = { kind: "talk", from: 2, to: 5, ms: 1, id: "c1", people: ["ana", "ben"], place: "Public Library", topic: "the levy", title: "", lead: 0, lines: [], before: 0 };
  const turnStep = { kind: "turn", from: 5, to: 9, ms: 1, at: 7, agentId: "ana", was: "undecided", now: "yes", title: "Ana walked home the long way", because: [{ kind: "talk", agentId: "ben", note: "", weight: 1 }] };
  const story = {
    version: 1, scenario: "", feed: "", town: "dover", events: 12, premise: "Ana wants the library open on Sundays. Three days to decide.", leads: ["cho", "ana"],
    days: [{ day: 1, date: "2026-04-01", at: 0, title: "" }], river: [], ms: 0,
    steps: [{ kind: "pass", from: 0, to: 2, ms: 1 }, talkStep, turnStep, { kind: "pass", from: 9, to: 12, ms: 1 }],
  } as unknown as TownStory;
  // The recorded change of mind is the eighth event of the recording.
  const recorded = after(started, begins(1), turns("ana", "undecided", "yes"));
  const opinionHistory = { ana: [{ ...recorded.opinionHistory.ana[0], eventCursor: 8 }] };
  const at = (eventCursor: number) => told({ ...recorded, opinionHistory: eventCursor > 7 ? opinionHistory : {}, eventCursor }, { dover: story }).dover;

  it("takes its premise and its leads from the cut", () => {
    expect(at(1)).toMatchObject({ premise: "Ana wants the library open on Sundays. Three days to decide.", last: null, now: null });
    expect(at(1).faces.map((f) => f.id)).toEqual(["cho", "ana"]);
  });

  it("does not go on saying there are three days left", () => {
    const later = replayReducer(recorded, { type: "EVENT", payload: begins(3) });
    expect(told(later, { dover: story }).dover.premise).toBe("Ana wants the library open on Sundays.");
  });

  it("letters the scene that is on", () => {
    expect(at(3)).toMatchObject({ now: { who: "Ana and Ben", what: "the levy" }, live: true, people: ["ana", "ben"] });
  });

  it("does not give a change of mind away before it has happened", () => {
    expect(at(6).now).toEqual({ who: "Ana", what: "thinking it over" });
    expect(at(6).last?.text).toMatch(/Ana and Ben talked about the levy\.$/);
    expect(at(8).now).toEqual({ who: "Ana", what: "leaned toward Yes" });
    expect(at(8).last).toEqual({ text: "Ana leaned toward Yes after talking with Ben.", when: "This morning" });
  });

  it("keeps the last scene once the town is quiet again", () => {
    expect(at(11).now).toBeNull();
    expect(at(11).last?.text).toBe("Ana leaned toward Yes after talking with Ben.");
  });
});

describe("the vote", () => {
  const voted = (n: number) => people.filter((p) => p.town === "dover").map((p) => (
    { type: "ballot_cast", agent_id: p.id, agent_name: p.id, town: "dover", option: "no", confidence: 70, reason: "", round: n }) as unknown as SimulationEvent);
  const tally = { mode: "ballots", tally: { no: 4 }, winner: "no", margin: 4, margin_pct: 100, turnout: 100, abstained: 0, eligible: 4 };
  const counted = { type: "election_result", town: "dover", per_town: { dover: tally }, district: null, round: 3 } as unknown as SimulationEvent;

  it("is at the ballot box while people are voting", () => {
    expect(told(after(started, begins(3), ...voted(3))).dover.now).toEqual({ who: "", what: "at the ballot box" });
  });

  it("says how the count went once it is in, and not before", () => {
    expect(told(after(started, begins(3), ...voted(3), counted)).dover).toMatchObject({
      now: { who: "", what: "the count is in" }, last: { text: "The count went to No." }, premise: "Ana, Ben, Cho and one neighbor live here.",
    });
  });
});

describe("the ring, in words", () => {
  const ids = ["yes", "no", "undecided"];
  it("names every stance somebody holds, and nobody else’s", () => {
    const say = (candidates: string[]) => leanInWords(leanOf(candidates.map((c, i) => resident(`r${i}`, "dover", c)), ids, "undecided"), "undecided", (id) => LABELS[id]);
    expect(say(["yes", "yes", "undecided"])).toBe("2 lean to Yes, 1 undecided");
    expect(say(["no"])).toBe("1 leans to No");
    expect(say(["yes", "no", "no"])).toBe("1 leans to Yes, 2 to No");
    // An option the scenario no longer has is nobody's stance.
    expect(say(["maybe", ""])).toBe("2 undecided");
  });
});

describe("keeper", () => {
  it("hands back the same object until the town changes", () => {
    const keep = keeper();
    const quiet = () => told(after(started, begins(1)));
    const first = keep(quiet());
    const second = keep(quiet());
    expect(second.dover).toBe(first.dover);
    const third = keep(told(after(started, begins(1), talk("c1", ["ana", "ben"], "rent", 1))));
    expect(third.dover).not.toBe(first.dover);
    expect(third.randolph).toBe(first.randolph);
  });
});
