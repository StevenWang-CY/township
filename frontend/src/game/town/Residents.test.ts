import { describe, expect, it, vi } from "vitest";
import type { Resident } from "./Residents";
import type { Pt } from "../NavGrid";
import type { Walker } from "../testing/street";

vi.mock("phaser", () => ({ default: {} }));
vi.mock("../AgentSprite", async () => {
  const street = await import("../testing/street");
  class AgentSprite extends street.Walker {
    alpha = 1;
    constructor(_: unknown, x: number, y: number, who: { id: string }) { super(who.id, x, y); }
    setPathResolver() {}
    setAlpha(a: number) { this.alpha = a; return this; }
    stepOut(then: () => void) { then(); }
    setIndoors() {}
    getManner() { return "idle"; }
    syncReplayState(x: number, y: number) { this.stopAt(x, y); this.alpha = 1; }
    destroy() { this.active = false; }
  }
  return { AgentSprite };
});
const { Clock } = await import("../testing/street");
const { Residents } = await import("./Residents");
const { SpotRegistry } = await import("../Spots");
const { WorldClock } = await import("../WorldClock");
const { createCast } = await import("../people/cast");

const PLACES: Record<string, { x: number; y: number }> = { Library: { x: 300, y: 300 }, Diner: { x: 800, y: 300 } };
const NELL = { id: "nell", name: "Nell", town: "dover", location: "Library", opinion: null } as unknown as Resident;

function townWith(agent: Resident, { stepTo = (_: unknown, to: Pt): Pt | null => to } = {}) {
  const clock = new Clock();
  const spots = new SpotRegistry([], () => true);
  let fades: Array<{ who: { alpha: number }; to: number; left: number; then?: () => void }> = [];
  const tweens = {
    killTweensOf: (who: object) => { fades = fades.filter((f) => f.who !== who); },
    add: (f: { targets: { alpha: number }; alpha: number; duration: number; onComplete?: () => void }) => { fades.push({ who: f.targets, to: f.alpha, left: f.duration, then: f.onComplete }); },
  };
  const landmarks = Object.entries(PLACES).map(([name, p]) => ({ name, x: p.x - 40, y: p.y - 80, width: 80, height: 60, type: "park" }));
  const talking = new Set<string>();
  const residents = new Residents({
    scene: { time: clock.time, tweens }, clock: new WorldClock({ startHour: 10 }), cast: () => createCast(null), scenarioTown: "dover", replay: true, bodies: new Map(),
    map: {
      spots, doors: new Map(Object.entries(PLACES)), landmarks, grid: { nearestWalkable: (x: number, y: number) => ({ x, y }) },
      resolve: (n: string) => (PLACES[n] ? n : undefined), landmark: (n: string) => landmarks.find((l) => l.name === n), door: (n: string) => PLACES[n],
      waysFrom: () => [{ x: 52, y: 400 }], route: () => null, stepTo,
    },
    player: () => null, stance: () => ({ optionId: "u", undecided: true, color: "#fff", confidence: 0 }), busy: (id: string) => talking.has(id),
    townColor: () => "#fff", onDoor() {}, inView: () => true, occupied: () => false,
  } as never);
  residents.sync([agent], { [agent.id]: { location: agent.location } });
  const run = (ms: number) => clock.run(ms, (frame) => {
    for (const { body } of residents.people.values()) (body as unknown as Walker).tick(frame);
    for (const f of fades) f.left -= frame;
    const over = fades.filter((f) => f.left <= 0);
    fades = fades.filter((f) => f.left > 0);
    for (const f of over) { f.who.alpha = f.to; f.then?.(); }
  });
  return { residents, talking, run, spots };
}

describe("room for two people talking", () => {
  const talkNear = (nell: { x: number; y: number }) => ({ x: nell.x + 10, y: nell.y + 4 });
  const apart = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);

  it("is made by whoever was standing there: a few steps to the side", () => {
    const { residents, run } = townWith(NELL);
    const { body } = residents.people.get("nell")!;
    const [mid, was] = [talkNear(body), { x: body.x, y: body.y }];
    residents.makeRoom(mid);
    run(10_000);
    expect(apart(body, mid)).toBeGreaterThan(54);
    expect(body.x, "away from them, not through them").toBeLessThan(was.x);
  });

  it("is made even when there is no room beside them", () => {
    const { residents, run, spots } = townWith(NELL, { stepTo: () => null });
    const { body } = residents.people.get("nell")!;
    const mid = talkNear(body);
    spots.reserveAt("talk", "ann", { x: mid.x - 16, y: mid.y }, "chat");
    spots.reserveAt("talk", "ben", { x: mid.x + 16, y: mid.y }, "chat");
    residents.makeRoom(mid);
    run(20_000);
    for (const p of [{ x: mid.x - 16, y: mid.y }, { x: mid.x + 16, y: mid.y }]) expect(apart(body, p)).toBeGreaterThan(22);
    expect(residents.isAt("nell", "Library"), "still at the library").toBe(true);
  });
});

describe("going to another town", () => {
  it("takes somebody out by the road, and they are gone", () => {
    const { residents, run } = townWith(NELL);
    residents.depart("nell");
    run(3000);
    expect(residents.people.has("nell")).toBe(true);
    run(30_000);
    expect(residents.people.has("nell")).toBe(false);
  });

  it("can be given up on the way out", () => {
    const { residents, run } = townWith(NELL);
    residents.depart("nell");
    run(3000);
    // Home again already, says the record, and at the place she had just left.
    expect(residents.isAt("nell", "Library")).toBe(false);
    residents.move("nell", "Library");
    run(60_000);
    expect(residents.isAt("nell", "Library")).toBe(true);
    expect(residents.people.get("nell")!.body.x).toBeCloseTo(300, -2);
  });

  it("waits until they have finished talking", () => {
    const { residents, talking, run } = townWith(NELL);
    talking.add("nell");
    residents.depart("nell");
    run(5000);
    expect(residents.people.get("nell")?.body.active).toBe(true);
    talking.delete("nell");
    residents.goHome("nell");
    run(30_000);
    expect(residents.people.has("nell")).toBe(false);
  });
});
