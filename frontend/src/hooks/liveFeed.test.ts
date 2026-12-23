import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SimulationEvent } from "../types/messages";
import { LiveFeed } from "./useWebSocket";

class FakeSocket {
  static OPEN = 1;
  static last: FakeSocket;
  readyState = 1;
  onopen?: () => void;
  onmessage?: (e: { data: string }) => void;
  onclose?: () => void;
  onerror?: () => void;
  constructor() { FakeSocket.last = this; }
  close() { this.onclose?.(); }
  say(...events: unknown[]) { for (const e of events) this.onmessage?.({ data: JSON.stringify(e) }); }
}

const started = { type: "simulation_started", agents: [{ id: "ana", name: "Ana", town: "dover", opinion: { candidate: "yes", confidence: 60 } }], towns: ["dover"] };
const line = (text: string) => ({ type: "agent_speech", agent_id: "ana", agent_name: "Ana", town: "dover", text, location: "Park" });

function town() {
  const feed = new LiveFeed();
  const log: string[] = [];
  feed.onEvent((e: SimulationEvent) => log.push(e.type === "agent_speech" ? e.text : e.type));
  feed.onJump(() => log.push(`now, ${feed.state.eventCursor} in`));
  feed.open();
  FakeSocket.last.onopen?.();
  return { feed, log, server: FakeSocket.last };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("WebSocket", FakeSocket);
  vi.stubGlobal("window", { location: { protocol: "http:", host: "town" } });
  vi.spyOn(console, "log").mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("a live town, for somebody who comes late", () => {
  it("takes in what was missed without acting it out, and is there", () => {
    const { feed, log, server } = town();
    server.say(started, line("one"), line("two"));
    expect(log).toEqual([]);
    vi.advanceTimersByTime(100);
    server.say(line("three"));
    vi.advanceTimersByTime(100);
    expect(log).toEqual([]);
    vi.advanceTimersByTime(100);
    expect(log).toEqual(["now, 4 in"]);
    expect(feed.get().agents.ana.name).toBe("Ana");
    server.say(line("four"));
    expect(log).toEqual(["now, 4 in", "four"]);
  });

  it("does not wait forever for a town that never stops talking", () => {
    const { log, server } = town();
    server.say(started);
    for (let i = 0; i < 80; i++) {
      server.say(line(`${i}`));
      vi.advanceTimersByTime(100);
    }
    expect(log[0]).toMatch(/^now, /);
    expect(log.length).toBeGreaterThan(5);
  });

  it("stops saying a day is going by when the server has started afresh", () => {
    const { feed, server } = town();
    server.say(started, line("one"));
    vi.advanceTimersByTime(300);
    expect(feed.get().simulationRunning).toBe(true);
    server.close();
    vi.advanceTimersByTime(3100);
    FakeSocket.last.onopen?.();
    vi.advanceTimersByTime(300);
    expect(feed.get()).toMatchObject({ connected: true, simulationRunning: false });
    // What was seen of that run can still be read.
    expect(feed.get().events).toHaveLength(2);
  });

  it("asks to be told from the beginning when a run it never saw is picked up again", () => {
    const { feed, server } = town();
    vi.advanceTimersByTime(300);
    const again = { ...started, run_id: "r1", resumed_from_day: 3 };
    server.say(again);
    const second = FakeSocket.last;
    expect(second).not.toBe(server);
    second.onopen?.();
    second.say({ ...started, run_id: "r1" }, line("on day one"), again, line("on day four"));
    vi.advanceTimersByTime(300);
    expect(feed.get().events.map((e) => e.type)).toEqual(["simulation_started", "agent_speech", "simulation_started", "agent_speech"]);
    expect(feed.get().simulationRunning).toBe(true);
    // Once is enough: a server that has lost the first days says what it can.
    second.say({ ...started, run_id: "r2", resumed_from_day: 1 });
    FakeSocket.last.onopen?.();
    FakeSocket.last.say({ ...started, run_id: "r2", resumed_from_day: 1 }, line("on day two"));
    vi.advanceTimersByTime(300);
    expect(feed.get().events).toHaveLength(2);
    feed.close();
  });

  it("is told again from the start after a dropped connection, just as quietly", () => {
    const { feed, log, server } = town();
    server.say(started, line("one"));
    vi.advanceTimersByTime(300);
    server.close();
    expect(feed.get().connected).toBe(false);
    vi.advanceTimersByTime(3100);
    FakeSocket.last.onopen?.();
    FakeSocket.last.say(started, line("one"), line("two"));
    vi.advanceTimersByTime(300);
    expect(log).toEqual(["now, 2 in", expect.stringMatching(/^now, /)]);
    expect(feed.get().events).toHaveLength(3);
    feed.close();
  });
});
