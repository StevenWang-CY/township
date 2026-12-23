import { describe, expect, it } from "vitest";
import { initialState, replayReducer, type WsState } from "../hooks/useWebSocket";
import type { AgentState, SimulationEvent } from "../types/messages";
import { lastCauseOf, mindChanges } from "./selectors";

function agent(id: string, town: string, candidate = "undecided"): AgentState {
  return {
    id, name: id[0].toUpperCase() + id.slice(1), town, occupation: "Resident",
    opinion: { candidate, confidence: 30, reasoning: "", top_issues: [] },
    location: "Town Hall", current_activity: "idle", initials: id.slice(0, 2).toUpperCase(), color: "#888888",
  };
}

function shift(id: string, town: string, from: string | null, to: string, more: Record<string, unknown> = {}): SimulationEvent {
  return {
    type: "opinion_changed", agent_id: id, agent_name: id[0].toUpperCase() + id.slice(1), town,
    old_opinion: from ? { candidate: from, confidence: 40, reasoning: "", top_issues: [] } : null,
    new_opinion: { candidate: to, confidence: 60, reasoning: "Because.", top_issues: [], dealbreaker: "If the bill passes anyway." },
    ...more,
  } as SimulationEvent;
}

const round = (n: number, day: number, date: string, beat: string) =>
  ({ type: "round_started", round: n, town: "dover", total_rounds: 3, day, date, weekday: "friday", beat }) as SimulationEvent;

const EVENTS: SimulationEvent[] = [
  { type: "simulation_started", agents: [agent("tom", "dover"), agent("carlos", "dover", "mejia"), agent("priya", "montclair", "hathaway")], towns: ["dover", "montclair"] } as SimulationEvent,
  round(0, 1, "2026-03-27", "morning"),
  shift("tom", "dover", null, "undecided"),
  shift("carlos", "dover", null, "mejia"),
  round(1, 1, "2026-03-27", "evening"),
  { type: "conversation_started", conversation: { id: "c1", participants: ["tom", "carlos"], participant_names: ["Tom", "Carlos"], town: "dover", location: "Bodega Row", topic: "rent", summary: "", round: 1, timestamp: "" } },
  shift("tom", "dover", "undecided", "mejia", {
    reason: "Rent keeps climbing.",
    influences: [{ kind: "conversation", ref: "conv:c1", agent_id: "carlos", direction: "toward", weight: 0.6, note: "He showed me the renewal letter." }],
  }),
  // As sure as before, or surer, is not a change of mind.
  shift("tom", "dover", "mejia", "mejia"),
  round(2, 2, "2026-03-28", "midday"),
  { type: "news_injected", headline: "Property tax bills climb again", description: "", round: 2, news_id: "property-tax", towns: [] },
  shift("tom", "dover", "mejia", "hathaway", {
    influences: [{ kind: "news", ref: "news:property-tax", direction: "toward", weight: 0.4, note: "Property tax bills" }],
  }),
  shift("priya", "montclair", "hathaway", "undecided", { influences: [] }),
];

const play = (events: readonly SimulationEvent[], from: WsState = initialState) =>
  events.reduce((s, payload) => replayReducer(s, { type: "EVENT", payload }), from);

describe("mindChanges", () => {
  const changes = mindChanges(play(EVENTS));

  it("lists every change of mind in the order they happened, and nothing else", () => {
    expect(changes.map((c) => [c.agentId, c.from, c.to, c.day])).toEqual([
      ["tom", "undecided", "mejia", 1], ["tom", "mejia", "hathaway", 2], ["priya", "hathaway", "undecided", 2],
    ]);
  });

  it("keeps what was said, where it was said, and what would change it again", () => {
    expect(changes[0]).toMatchObject({ said: "Because.", unless: "If the bill passes anyway.", place: "Bodega Row", was: 40, sure: 60, derived: false });
    expect(changes[0].causes[0]).toMatchObject({ kind: "talk", agentId: "carlos", talkId: "c1", way: "with", note: "He showed me the renewal letter." });
  });

  it("finds the whole headline behind a clipped note", () => {
    expect(changes[1].causes[0]).toMatchObject({ kind: "news", headline: "Property tax bills climb again" });
    expect(changes[1].place).toBeNull();
  });

  it("knows when somebody has come back to an answer", () => {
    const back = mindChanges(play([...EVENTS, shift("tom", "dover", "hathaway", "mejia", { influences: [] })]));
    expect(back.filter((c) => c.agentId === "tom").map((c) => c.again)).toEqual([false, false, true]);
  });

  it("hands back the same objects as the run goes on, so rows can stand still", () => {
    const half = play(EVENTS.slice(0, 9));
    const before = mindChanges(half);
    const after = mindChanges(play(EVENTS.slice(9), half));
    expect(before).toHaveLength(1);
    expect(after[0]).toBe(before[0]);
  });

  it("falls back to the short reason once the event itself has scrolled away", () => {
    const state = play(EVENTS);
    // A fresh history point stands for a page opened late on a long live run.
    const history = Object.fromEntries(Object.entries(state.opinionHistory).map(([id, points]) => [id, points.map((p) => ({ ...p }))]));
    const [first] = mindChanges({ ...state, opinionHistory: history, events: [], eventHistoryStart: state.eventCursor });
    expect(first).toMatchObject({ said: "Rent keeps climbing.", unless: null });
  });
});

describe("lastCauseOf", () => {
  it("says what last moved somebody, or nothing at all", () => {
    const state = play(EVENTS);
    expect(lastCauseOf(state, "tom")).toBe("Changed their mind after reading “Property tax bills climb again”");
    expect(lastCauseOf(state, "priya")).toBe("Changed their mind after reading “Property tax bills climb again”");
    expect(lastCauseOf(state, "carlos")).toBeUndefined();
  });

  it("names the talk the record cites, as the ledger does, even when the engine called it reflection", () => {
    const state = play([...EVENTS, shift("tom", "dover", "hathaway", "mejia", {
      trigger: { kind: "reflection" },
      influences: [
        { kind: "news", ref: "news:property-tax", direction: "away", weight: 0.9, note: "Property tax bills → hathaway on taxes" },
        { kind: "conversation", ref: "conv:c1", agent_id: "carlos", direction: "toward", weight: 0.3, note: "He showed me the renewal letter." },
      ],
    })]);
    expect(lastCauseOf(state, "tom")).toBe("Changed their mind after talking with Carlos");
  });
});
