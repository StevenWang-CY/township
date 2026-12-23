import { describe, expect, it, vi } from "vitest";
import { initialState, replayReducer, type WsState } from "../hooks/useWebSocket";
import type { SimulationEvent } from "../types/messages";
import { Clock, Walker } from "./testing/street";

vi.mock("phaser", () => ({ default: { Scenes: { Events: { UPDATE: "update" } } } }));
const { StageDriver } = await import("./StageDriver");
const { Staging } = await import("./town/Staging");
const { Sayings } = await import("./town/Sayings");
const { advanceStage } = await import("./town/clock");
const { SpeechBoard } = await import("./people/speech");

type Tier = "voice" | "neighbor";
interface Who { id: string; tier?: Tier; x: number; home?: string }

/** A live town with a real stage in it. The record can run as far ahead of
 *  the stage as it does on a real server. */
function liveTown(people: Who[]) {
  const clock = new Clock();
  const told: string[] = [];
  const hearing = new Map<string, Set<(arg: never) => void>>();
  const events = {
    on: (name: string, fn: (arg: never) => void) => { hearing.set(name, (hearing.get(name) ?? new Set()).add(fn)); },
    off: (name: string, fn: (arg: never) => void) => { hearing.get(name)?.delete(fn); },
    emit: (name: string, arg?: unknown) => { for (const fn of hearing.get(name) ?? []) fn(arg as never); },
  };
  const bag = new Map<string, unknown>();
  const scene: Record<string, unknown> = { events, time: clock.time, data: { get: (k: string) => bag.get(k), set: (k: string, v: unknown) => bag.set(k, v) } };
  const board = SpeechBoard.of(scene as never);
  const bodies = new Map(people.map(({ id, x }) => {
    const body = new Walker(id, x, 400);
    // A card is up for as long as it takes to say, and Staging waits for it.
    return [id, Object.assign(body, { say: (pages: string[], opts: object = {}) => board.say(id, pages, clock.now, opts as never) })];
  }));
  const staging = new Staging({
    scene, body: (id: string) => bodies.get(id), meetingPoints: (_ids: string[], _place: string, near: object) => [near],
    standable: () => true, occupied: () => false, claim() {}, release() {}, goHome() {}, bond: () => ({ agree: true, opposed: false }),
    onVoice: (_talk: unknown, id: string) => told.push(`${id} speaks`),
    onParted: (talk: { people: string[] }) => { told.push(`${talk.people.join(" and ")} part`); events.emit("parted", talk); },
  } as never);
  let polls = false;
  Object.assign(scene, {
    staging, agentSprites: bodies, sayings: new Sayings(() => {}), residents: { isAt: () => false },
    setOptionColors() {}, bootstrapResidents() {}, syncReplayState() { staging.clear(); }, setPace() {}, setWorldTime() {}, setWeather() {}, turnDay() {},
    applyEnvironmentState: (env: { pollsOpen: boolean }) => { polls = env.pollsOpen; }, getCivicState: () => ({ pollingOpen: polls }),
    updateAgentOpinion: (id: string) => { told.push(`${id}'s mind`); return "flip"; }, playOpinionShiftBeat: (id: string) => told.push(`the camera goes to ${id}`),
    castBallot: (id: string) => told.push(`${id} votes, polls ${polls ? "open" : "shut"}`),
    hasAgent: (id: string) => bodies.has(id), departResident: (id: string) => told.push(`${id} leaves town`), moveAgent: (id: string) => told.push(`${id} moves`), arriveResident: (who: { id: string }) => told.push(`${who.id} arrives`),
    handleConversationStarted: (talk: never, cue: { staged?: boolean }) => staging.begin(talk, cue.staged === false ? "murmur" : "staged"),
    handleConversationEnded: (id: string, summary?: string) => staging.end(id, { summary }),
    showAgentSpeech: (id: string, pages: string[], ms?: number) => { if (!staging.talkOf(id)) told.push(`${id} speaks alone`); staging.line(id, pages, { holdMs: ms }); },
  });

  let state: WsState = initialState;
  const watching = new Set<(event: SimulationEvent, index: number) => void>();
  const feed = { get state() { return state; }, subscribe: () => () => {}, onEvent: (fn: never) => { watching.add(fn); return () => {}; }, onJump: () => () => {} };
  const frame = { undecidedId: "undecided", labels: { yes: "Yes", no: "No" }, roundPlan: [], totalRounds: 1 };
  new StageDriver({ scene, town: "dover", feed, engine: null, frame, colorOf: () => "#000000" } as never);

  const say = (event: object) => {
    state = replayReducer(state, { type: "EVENT", payload: event as SimulationEvent });
    for (const fn of watching) fn(event as SimulationEvent, state.eventCursor - 1);
  };
  const agents = people.map(({ id, tier = "voice", home = "dover" }) => ({
    id, name: id, town: home, home_town: home, tier, location: "Mill", opinion: { candidate: "undecided", confidence: 40, reasoning: "", top_issues: [] },
  }));
  say({ type: "simulation_started", agents, towns: ["dover"], plan: [{ round: 1, phases: ["converse", "decide"] }] });
  return {
    told, say,
    talk(id: string, who: string[], ...lines: Array<[string, string]>) {
      say({ type: "conversation_started", conversation: { id, participants: who, participant_names: who, town: "dover", location: "Mill", topic: "the road" } });
      for (const [agent_id, text] of lines) say({ type: "agent_speech", agent_id, agent_name: agent_id, town: "dover", text, conversation_id: id });
      say({ type: "conversation_ended", conversation_id: id, summary: "" });
    },
    turn: (id: string) => say({
      type: "opinion_changed", agent_id: id, agent_name: id, town: "dover",
      old_opinion: { candidate: "undecided", confidence: 40 }, new_opinion: { candidate: "yes", confidence: 62, reasoning: "", top_issues: [], round_number: 1 }, influences: [],
    }),
    run: (ms: number) => clock.run(ms, (frameMs) => { for (const b of bodies.values()) b.tick(frameMs); staging.update(advanceStage(scene as never, frameMs)); }),
  };
}

const ROAD: Array<[string, string]> = [
  ["ana", "The road by the mill has been closed since spring, you know."], ["ben", "And nobody will say when it opens."], ["ana", "Somebody will have to, before the vote."],
];

describe("a live town that runs ahead of its stage", () => {
  it("changes nobody's mind before we have heard the talk that did it", () => {
    const { told, talk, turn, run } = liveTown([{ id: "ana", x: 100 }, { id: "ben", x: 160 }]);
    talk("t1", ["ana", "ben"], ...ROAD);
    turn("ben");
    expect(told).toEqual([]);
    run(40_000);
    const [lastWord, parted, mind, camera] = ["ana speaks", "ana and ben part", "ben's mind", "the camera goes to ben"].map((s) => told.lastIndexOf(s));
    expect(lastWord).toBeGreaterThan(-1);
    expect([lastWord, parted, mind, camera]).toEqual([lastWord, lastWord + 1, lastWord + 2, lastWord + 3]);
  });

  it("does not take the camera from people who are talking", () => {
    const { told, talk, turn, run } = liveTown([{ id: "ana", x: 100 }, { id: "ben", x: 160 }, { id: "cy", x: 700 }]);
    talk("t1", ["ana", "ben"], ...ROAD);
    turn("cy");
    // It happens, where they stand. Nobody looks away from the talk for it.
    expect(told).toEqual(["cy's mind"]);
    run(40_000);
    expect(told).not.toContain("the camera goes to cy");
  });

  it("lets nobody say half of a conversation the stage has no room for", () => {
    const { told, talk, run } = liveTown([{ id: "ana", x: 100 }, { id: "nora", tier: "neighbor", x: 160 }, { id: "omar", tier: "neighbor", x: 500 }]);
    talk("t1", ["ana", "nora"], ["ana", "The road by the mill is closed."], ["nora", "Since spring."]);
    run(4000);
    talk("t2", ["nora", "omar"], ["nora", "We were talking about the road."], ["omar", "They always are."]);
    run(40_000);
    expect(told).not.toContain("omar speaks alone");
    expect(told).not.toContain("omar speaks");
  });

  it("opens the polls for the first ballot, in a round that is for more than voting", () => {
    const { told, say } = liveTown([{ id: "ana", x: 100 }, { id: "ben", x: 160 }]);
    say({ type: "round_started", round: 1, total_rounds: 1, town: "dover" });
    say({ type: "ballot_cast", agent_id: "ana", agent_name: "ana", town: "dover", option: "yes", confidence: 60, reason: "", round: 1 });
    expect(told).toEqual(["ana votes, polls open"]);
  });

  it("sees a visitor off as well as anybody who lives here", () => {
    const { told, say } = liveTown([{ id: "ana", x: 100 }, { id: "guest", x: 160, home: "salem" }]);
    say({ type: "agent_moved", agent_id: "guest", town: "salem", to_location: "Station" });
    expect(told).toEqual(["guest leaves town"]);
  });
});
