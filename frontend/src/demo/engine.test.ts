import { describe, expect, it, vi } from "vitest";
import type { TownStory } from "../lib/story/types";
import type { SimulationEvent } from "../types/messages";
import { ReplayEngine, type EngineSource } from "./engine";
import type { FeedIndex } from "./feedFormat";

const agent = (id: string, town: string) => ({
  id, name: id, town, occupation: "x", location: "Town Hall", current_activity: "idle", initials: "X", color: "#888888",
  opinion: { candidate: "undecided", confidence: 30, reasoning: "", top_issues: [] },
});
const roster = [agent("ana", "dover"), agent("ben", "dover")];
const events: SimulationEvent[] = [
  { type: "simulation_started", agents: roster, towns: ["dover"] },
  ...Array.from({ length: 9 }, (_, i) => ({ type: "world_clock_tick", hour: 7 + i, minute: 0 })),
  { type: "conversation_started", conversation: { id: "c1", participants: ["ana", "ben"], participant_names: [], town: "dover", location: "Town Hall", topic: "", summary: "", round: 1, timestamp: "" } },
  { type: "agent_speech", agent_id: "ana", agent_name: "ana", text: "One.", town: "dover" },
  { type: "agent_speech", agent_id: "ben", agent_name: "ben", text: "Two.", town: "dover" },
  ...Array.from({ length: 7 }, (_, i) => ({ type: "world_clock_tick", hour: 16 + i, minute: 0 })),
] as unknown as SimulationEvent[];

const story: TownStory = {
  version: 1, scenario: "s", feed: "campaign", town: "dover", events: events.length, premise: "", leads: [], days: [], river: [], ms: 12_000,
  steps: [
    { kind: "pass", from: 0, to: 10, ms: 2000 },
    {
      kind: "talk", from: 10, to: 13, ms: 8000, id: "c1", people: ["ana", "ben"], place: "Town Hall", topic: "t", title: "t", lead: 2000, before: 0,
      lines: [{ at: 11, agentId: "ana", pages: ["One."], ms: 2500, tone: "neutral" }, { at: 12, agentId: "ben", pages: ["Two."], ms: 2500, tone: "neutral" }],
    },
    { kind: "pass", from: 13, to: 20, ms: 2000 },
  ],
};
const index: FeedIndex = {
  version: 1, scenario: "s", feed: "campaign", events: events.length, roster: roster as unknown as FeedIndex["roster"], firstLine: 11,
  chunks: [
    { file: "d0", from: 0, to: 10, day: 0, date: null, bytes: 1 },
    { file: "d1", from: 10, to: 20, day: 1, date: null, bytes: 1 },
  ],
  stories: { dover: "story" },
};

function source(overrides: Record<string, unknown> = {}): EngineSource {
  const files: Record<string, unknown> = { "s.index.json": index, d0: events.slice(0, 10), d1: events.slice(10), story, ...overrides };
  return { json: async <T,>(file: string) => { if (!(file in files)) throw new Error(`HTTP 404 ${file}`); return files[file] as T; } };
}

async function open(over?: Record<string, unknown>) {
  const engine = new ReplayEngine(source(over), "s");
  await engine.open("dover", true);
  await vi.waitFor(() => expect(engine.eventAt(19)).toBeDefined());
  return engine;
}
const run = (e: ReplayEngine, ms: number, step = 50) => { for (let t = 0; t < ms; t += step) e.advance(step); };

describe("the replay engine", () => {
  it("is ready after the first day, then plays every event once and stops", async () => {
    const e = await open();
    const seen: number[] = [];
    e.onEvent((_, i) => seen.push(i));
    const from = e.view.position;
    run(e, 14_000);
    expect(seen).toEqual(Array.from({ length: 20 - from }, (_, i) => from + i));
    expect(e.view).toMatchObject({ ended: true, playing: false, position: 20 });
  });

  it("already knows the hour before the first thing happens, and nothing else", async () => {
    const early = [events[0], { type: "world_clock_tick", hour: 5, minute: 30 }, ...events.slice(2)] as SimulationEvent[];
    const e = new ReplayEngine(source({ d0: early.slice(0, 10) }), "s");
    await e.open("dover", false);
    e.seekTo(0);
    expect(e.view.position).toBe(0);
    expect(e.view.ws.worldClock).toEqual({ hour: 5, minute: 30 });
    expect(e.view.ws.agents).toEqual({});
    expect(e.state.worldClock).toEqual({ hour: 8, minute: 0 });
  });

  it("waits for people to arrive before anyone speaks, but not forever", async () => {
    const e = await open();
    let settled = false;
    e.gate = () => settled;
    run(e, 6000);
    expect(e.view.position).toBe(11);
    settled = true;
    run(e, 100);
    expect(e.view.position).toBe(12);

    const f = await open();
    f.gate = () => false;
    run(f, 4000 + 7000);
    expect(f.view.position).toBeGreaterThan(11);
  });

  it("stands exactly where it is asked to, forwards and back", async () => {
    const e = await open();
    const jumps = vi.fn();
    e.onJump(jumps);
    e.seekTo(12);
    expect(e.view.position).toBe(12);
    expect(e.state.eventCursor).toBe(12);
    e.seekTo(3);
    expect(e.state.eventCursor).toBe(3);
    e.seekToStep(1);
    expect(e.view.placed?.step.kind).toBe("talk");
    expect(jumps).toHaveBeenCalledTimes(3);
  });

  it("is already there when the stage is told of a jump", async () => {
    const e = await open();
    const seen: unknown[] = [];
    e.onJump(() => seen.push({ at: e.view.position, time: e.view.time, on: e.view.placed?.step.kind }));
    const talk = e.timing!.placed[1];
    e.seekToStep(1);
    e.seekToTime(0);
    e.seekToStep(1);
    await e.setTown("dover");
    const here = { at: talk.step.from, time: talk.start, on: "talk" };
    expect(seen).toEqual([here, { at: 1, time: 0, on: "pass" }, here, expect.objectContaining({ at: talk.step.from, on: expect.any(String) })]);
    expect((seen[3] as { time: number }).time).toBe(e.view.time);
  });

  it("goes to a day that has not arrived yet as soon as it does, to the very moment", async () => {
    const asked: string[] = [];
    let arrive = () => {};
    const slow = new Promise<void>((r) => { arrive = r; });
    const all = source({
      "s.index.json": { ...index, chunks: [index.chunks[0], { ...index.chunks[1], to: 15 }, { file: "d2", from: 15, to: 20, day: 2, date: null, bytes: 1 }] },
      d1: events.slice(10, 15), d2: events.slice(15),
    });
    const e = new ReplayEngine({ json: async <T,>(file: string) => { asked.push(file); if (file === "d1") await slow; return all.json<T>(file); } }, "s");
    await e.open("dover", true);
    const pass = e.timing!.placed[2];
    const here = e.view.position;
    e.seekToStep(2);
    e.seekToTime(pass.start + 1500);
    expect(e.view).toMatchObject({ buffering: true, position: here });
    run(e, 500);
    expect(e.view.position).toBe(here);
    // The last day is already on its way while the one before it is late.
    expect(asked.filter((f) => f === "d1")).toHaveLength(1);
    expect(asked).toContain("d2");
    arrive();
    await vi.waitFor(() => expect(e.view.buffering).toBe(false));
    expect(e.view.time).toBeCloseTo(pass.start + 1500);
    expect(asked.filter((f) => f === "d2")).toHaveLength(1);
  });

  describe("on a slow or broken line", () => {
    const towns = { dover: "story", salem: "salem", essex: "essex" };
    const cut = (town: string) => ({ ...story, town });
    /** A source where chosen files wait to be let through, or fail a few times first. */
    function line(slow: string[], failing: Record<string, number> = {}, files: Record<string, unknown> = {}) {
      const all = source({ "s.index.json": { ...index, stories: towns }, salem: cut("salem"), essex: cut("essex"), ...files });
      const gates = new Map(slow.map((file) => {
        let open = () => {};
        return [file, { arrived: new Promise<void>((r) => { open = r; }), open: () => open() }] as const;
      }));
      const left = { ...failing };
      const json = async <T,>(file: string): Promise<T> => {
        await gates.get(file)?.arrived;
        if ((left[file] ?? 0) > 0) { left[file]--; throw new Error("Failed to fetch"); }
        return all.json<T>(file);
      };
      return { json, arrive: (file: string) => gates.get(file)?.open() };
    }

    it("has its story and its cast, even when the page asked before the recording was here", async () => {
      const { json, arrive } = line(["s.index.json"]);
      const e = new ReplayEngine({ json }, "s");
      const opening = e.open("dover", false);
      await e.setTown("dover");
      const before = e.view.ws.agentRoster;
      arrive("s.index.json");
      await opening;
      expect(e.view).toMatchObject({ ready: true, town: "dover", story: { town: "dover" } });
      // Whoever compares the cast by identity has to see that people came.
      expect(before).toEqual({});
      expect(e.view.ws.agentRoster).not.toBe(before);
      expect(Object.keys(e.view.ws.agentRoster)).toEqual(["ana", "ben"]);
    });

    it("plays the town that was asked for last, whichever story comes first", async () => {
      const { json, arrive } = line(["salem", "d0"]);
      const e = new ReplayEngine({ json }, "s");
      const opening = e.open("dover", false);
      await vi.waitFor(() => expect(Object.keys(e.agentRoster)).toHaveLength(2));
      const first = e.setTown("salem");
      const last = e.setTown("essex");
      arrive("salem");
      arrive("d0");
      expect(await first).toBe(false);
      await Promise.all([last, opening]);
      expect(e.view).toMatchObject({ ready: true, town: "essex", story: { town: "essex" } });
    });

    it("asks once more for a story that was lost on the way", async () => {
      const { json } = line([], { story: 2 });
      const e = new ReplayEngine({ json }, "s");
      await e.open("dover", false);
      expect(e.view).toMatchObject({ ready: true, story: null });
      await vi.waitFor(() => expect(e.view.story?.town).toBe("dover"));
    });

    it("keeps asking for the days that are missing, and says that it is waiting", async () => {
      vi.useFakeTimers();
      try {
        const { json } = line([], { d1: 7 });
        const e = new ReplayEngine({ json }, "s");
        await e.open("dover", true);
        await vi.advanceTimersByTimeAsync(20_000);
        expect(e.view.error).toBe("Failed to fetch");
        expect(e.eventAt(10)).toBeUndefined();
        await vi.advanceTimersByTimeAsync(60_000);
        expect(e.view.error).toBeNull();
        expect(e.eventAt(19)).toBeDefined();
      } finally {
        vi.useRealTimers();
      }
    });

    it("stands still while the next day is on its way, and does not go back and forth", async () => {
      const { json, arrive } = line(["d1"]);
      const e = new ReplayEngine({ json }, "s");
      await e.open("dover", true);
      const times: number[] = [];
      for (let ms = 0; ms < 8000; ms += 16) { e.advance(16); times.push(e.view.time); }
      expect(e.view.buffering).toBe(true);
      expect(times.every((t, i) => i === 0 || t >= times[i - 1])).toBe(true);
      expect(times.at(-1)).toBe(times.at(-100));
      arrive("d1");
      await vi.waitFor(() => expect(e.eventAt(19)).toBeDefined());
      run(e, 14_000);
      expect(e.view.ended).toBe(true);
    });
  });

  it("refuses a story cut from some other recording", async () => {
    const e = await open({ story: { ...story, events: 999 } });
    expect(e.view.story).toBeNull();
    run(e, 60_000, 100);
    expect(e.view.ended).toBe(true);
  });

  it("plays a recording that was staged as one file", async () => {
    const engine = new ReplayEngine({ json: async <T,>(file: string) => { if (file !== "s.json") throw new Error("404"); return { events } as T; } }, "s");
    await engine.open("dover", false);
    expect(engine.view).toMatchObject({ ready: true, playing: false, duration: 20, story: null, talkIndex: 11 });
    expect(engine.view.position).toBeGreaterThan(0);
  });

  it("tells React rarely, and at once when something changes on screen", async () => {
    const e = await open();
    const renders = vi.fn();
    e.subscribe(renders);
    run(e, 1000, 16);
    expect(renders.mock.calls.length).toBeLessThan(12);
  });

  it("says so when there is nothing to play", async () => {
    const engine = new ReplayEngine({ json: async () => { throw new Error("HTTP 500"); } }, "s");
    await engine.open("dover", true);
    expect(engine.view).toMatchObject({ ready: false, error: "HTTP 500" });
  });
});
