import { describe, expect, it, vi } from "vitest";
import type { AgentSprite } from "../AgentSprite";
import type { Pt } from "../NavGrid";
import { Walk } from "../people/gait";
import { Crowd, type CrowdHost } from "./Crowd";

const body = (agentId: string, x: number, y = 100, over: Partial<Record<"walking" | "indoors" | "seated", boolean>> = {}) => ({
  agentId, x, y, active: true, isIndoors: () => Boolean(over.indoors), isWalking: () => Boolean(over.walking), seated: Boolean(over.seated),
  getWalkVector: () => null, getCompanionPoint: () => null, giveWay: () => {}, easeOff: () => {},
}) as unknown as AgentSprite & { seated: boolean };

function street(...people: Array<AgentSprite & { seated: boolean }>) {
  const stepAside = vi.fn();
  const crowd = new Crowd({
    bodies: () => people, player: () => null, anchored: (b) => (b as typeof people[number]).seated, stepAside, footing: () => "good", talks: () => [], talking: () => [],
  });
  const wait = (ms: number) => { for (let t = 0; t < ms; t += 100) crowd.update(100); };
  return { stepAside, wait };
}

describe("room to stand", () => {
  it("lets someone at a stranger's elbow notice, then step aside once", () => {
    const [ana, ben] = [body("ana", 100), body("ben", 112)];
    const { stepAside, wait } = street(ana, ben);
    wait(200);
    expect(stepAside).not.toHaveBeenCalled();
    wait(300);
    expect(stepAside).toHaveBeenCalledTimes(1);
    expect(stepAside).toHaveBeenCalledWith(ben, ana);
  });

  it("never moves whoever is sitting, talking or in the queue: the other one goes", () => {
    const [ana, ben] = [body("ana", 100), body("ben", 112, 100, { seated: true })];
    const { stepAside, wait } = street(ana, ben);
    wait(600);
    expect(stepAside).toHaveBeenCalledWith(ana, ben);
    const both = street(body("ana", 100, 100, { seated: true }), body("ben", 112, 100, { seated: true }));
    both.wait(2000);
    expect(both.stepAside).not.toHaveBeenCalled();
  });

  it("minds only people who are standing there", () => {
    const passing = street(body("ana", 100), body("ben", 112, 100, { walking: true }), body("cy", 96, 100, { indoors: true }), body("dee", 140));
    passing.wait(2000);
    expect(passing.stepAside).not.toHaveBeenCalled();
  });
});

/** Somebody on a real route, drawn where they lean, as the town draws them. */
class Pedestrian {
  readonly active = true;
  readonly walk: Walk | null;
  readonly gone: Pt[] = [];
  detoured = 0;
  waited = 0;
  private berth = { x: 0, y: 0 };
  private goal = { x: 0, y: 0 };
  constructor(readonly agentId: string, private readonly from: Pt, to: Pt | null, pace = 38) { this.walk = to ? new Walk(from, [to], pace, { speed: pace }) : null; }
  get x(): number { return this.walk?.position.x ?? this.from.x; }
  get y(): number { return this.walk?.position.y ?? this.from.y; }
  get at(): Pt { return { x: this.x + this.berth.x, y: this.y + this.berth.y }; }
  isIndoors(): boolean { return false; }
  isWalking(): boolean { return this.walk !== null && !this.walk.done; }
  getWalkVector(): Pt | null { return this.walk?.heading ?? null; }
  getCompanionPoint(): Pt | null { return null; }
  getPace() { return { now: this.walk?.currentSpeed ?? 0, wanted: this.walk?.pace ?? 0, left: this.walk?.remaining ?? 0 }; }
  hasDetoured(): boolean { return this.detoured > 0; }
  detour(): boolean { this.detoured++; return false; }
  easeOff(share: number): void { if (this.walk) this.walk.limit = share; }
  giveWay(x: number, y: number): void { this.goal = { x, y }; }
  tick(ms: number): void {
    const before = { x: this.x, y: this.y };
    this.walk?.step(ms);
    if (this.isWalking() && this.x === before.x && this.y === before.y) this.waited += ms;
    const k = 1 - Math.exp(-ms / 170);
    const to = this.isWalking() ? this.goal : { x: 0, y: 0 };
    this.berth = { x: this.berth.x + (to.x - this.berth.x) * k, y: this.berth.y + (to.y - this.berth.y) * k };
    this.gone.push(this.at);
  }
}

/** Let everybody walk, and say how close any two of them came. */
function walkOut(people: Pedestrian[], over: Partial<CrowdHost> = {}, ms = 9000): number {
  const crowd = new Crowd({
    bodies: () => people as unknown as AgentSprite[], player: () => null, anchored: () => true, stepAside: () => {}, footing: () => "good", talks: () => [], talking: () => [], ...over,
  });
  let closest = Infinity;
  for (let t = 0; t < ms; t += 50) {
    crowd.update(50);
    for (const p of people) p.tick(50);
    // They start and finish wherever the test puts them.
    if (t < 600) continue;
    for (const [i, a] of people.entries()) for (const b of people.slice(i + 1)) closest = Math.min(closest, Math.hypot(a.at.x - b.at.x, a.at.y - b.at.y));
  }
  return closest;
}

const east = (id: string, y: number, x = 0) => new Pedestrian(id, { x, y }, { x: x + 280, y });
const west = (id: string, y: number, x = 280) => new Pedestrian(id, { x, y }, { x: x - 280, y });

describe("a talk we are watching", () => {
  /** The ways somebody was asked to go round. */
  const asked = (y: number, over: Partial<CrowdHost> = {}) => {
    const round: Array<Array<{ x: number; y: number; r: number }>> = [];
    const ana = east("ana", y);
    ana.detour = (...avoid: unknown[]) => { round.push(avoid[0] as Array<{ x: number; y: number; r: number }>); ana.detoured++; return false; };
    walkOut([ana], { talking: () => [{ x: 140, y: 100 }], ...over });
    return round;
  };

  it("is walked round, not through what we see of it", () => {
    const [round, ...more] = asked(112);
    expect(more).toEqual([]);
    // Below their feet, as far down as somebody else's head would cover them.
    expect(round).toContainEqual({ x: 140, y: 115, r: 13 });
  });

  it("is in nobody's way who passes behind it, or well below", () => {
    for (const y of [84, 134]) expect(asked(y), `at ${y}`).toEqual([]);
    expect(asked(112, { talking: () => [] })).toEqual([]);
  });
});

describe("walking about", () => {
  it("two people meeting make room for each other, whichever lines they are on", () => {
    for (const apart of [-20, -16, -12, -8, -4, 0, 4, 8, 12, 16, 20]) {
      expect(walkOut([east("ana", 100), west("ben", 100 + apart)]), `lines ${apart} px apart`).toBeGreaterThan(11);
    }
  });

  it("on the same line each keeps to their own right, and each gives about half", () => {
    const [ana, ben] = [east("ana", 100), west("ben", 100)];
    walkOut([ana, ben]);
    // Heading east, right is south; heading west, right is north.
    const south = Math.max(...ana.gone.map((p) => p.y)) - 100;
    const north = 100 - Math.min(...ben.gone.map((p) => p.y));
    expect(south).toBeGreaterThan(4);
    expect(north).toBeGreaterThan(4);
    expect(Math.abs(south - north)).toBeLessThan(7);
  });

  it("people going the same way walk side by side, or in file with a step between", () => {
    expect(walkOut([east("ana", 100), east("ben", 100, 4)], {}, 6000)).toBeGreaterThan(10);
    const [front, back] = [east("ben", 100, 14), new Pedestrian("ana", { x: 0, y: 100 }, { x: 294, y: 100 }, 44)];
    expect(walkOut([front, back], {}, 6000)).toBeGreaterThan(10);
  });

  it("four people let out of the same door sort themselves out", () => {
    const people = ["ana", "ben", "cy", "dee"].map((id, i) => east(id, 100, i * 3));
    let near = 0;
    let looks = 0;
    const crowd = new Crowd({ bodies: () => people as unknown as AgentSprite[], player: () => null, anchored: () => true, stepAside: () => {}, footing: () => "good", talks: () => [], talking: () => [] });
    for (let t = 0; t < 6000; t += 50) {
      crowd.update(50);
      for (const p of people) p.tick(50);
      if (t < 2500) continue;
      for (const [i, a] of people.entries()) for (const b of people.slice(i + 1)) { looks++; if (Math.hypot(a.at.x - b.at.x, a.at.y - b.at.y) < 7) near++; }
    }
    expect(near / looks).toBeLessThan(0.05);
  });

  it("where two ways cross, whoever has the other on their right waits, and only they do", () => {
    // Ana goes east; Ben comes up from the south, on her right. The paths are
    // too narrow to lean.
    const ana = east("ana", 100);
    const ben = new Pedestrian("ben", { x: 140, y: 240 }, { x: 140, y: -40 });
    const footing = (x: number, y: number) => (Math.abs(y - 100) < 6 || Math.abs(x - 140) < 6 ? "good" as const : "none" as const);
    expect(walkOut([ana, ben], { footing }, 12_000)).toBeGreaterThan(9);
    expect(ana.waited).toBeGreaterThan(0);
    expect(ana.waited).toBeLessThan(2500);
    expect(ben.waited).toBe(0);
    expect(ana.walk?.done && ben.walk?.done).toBe(true);
  });

  it("nobody waits for ever, even if everybody is on somebody's right", () => {
    const people = [
      east("ana", 100, 0), new Pedestrian("ben", { x: 140, y: 240 }, { x: 140, y: -40 }),
      west("cy", 100), new Pedestrian("dee", { x: 140, y: -40 }, { x: 140, y: 240 }),
    ];
    walkOut(people, {}, 16_000);
    for (const p of people) expect(p.walk?.done, p.agentId).toBe(true);
  });

  it("somebody standing in the way is passed with room to spare", () => {
    for (const off of [-9, -4, 0, 4, 9]) {
      const ana = east("ana", 100);
      expect(walkOut([ana, new Pedestrian("ben", { x: 140, y: 100 + off }, null)]), `standing ${off} px off the line`).toBeGreaterThan(10);
    }
  });

  it("nobody cuts between two people who are talking", () => {
    // They stand either side of the line; the only way through is between them.
    const pair = [new Pedestrian("ben", { x: 140, y: 88 }, null), new Pedestrian("cy", { x: 140, y: 112 }, null)];
    const ana = east("ana", 98);
    walkOut([ana, ...pair], { talks: () => [{ x: 140, y: 100 }] });
    const there = ana.gone.reduce((a, b) => (Math.abs(b.x - 140) < Math.abs(a.x - 140) ? b : a));
    expect(ana.detoured > 0 || Math.abs(there.y - 100) > 12).toBe(true);
  });

  it("nobody leans into a hedge to do it, and off the kerb only when they must", () => {
    // The kerb is a step to the south, and all the room is to the north.
    const kerb = (_x: number, y: number) => (y < 104 ? "good" as const : "kerb" as const);
    const wide = [east("ana", 100), west("ben", 100)];
    expect(walkOut(wide, { footing: kerb })).toBeGreaterThan(9);
    for (const p of wide.flatMap((w) => w.gone)) expect(p.y).toBeLessThan(108);
    const footing = (_x: number, y: number) => (y < 104 ? "good" as const : "none" as const);
    const [ana, ben] = [east("ana", 100), west("ben", 100)];
    expect(walkOut([ana, ben], { footing })).toBeGreaterThan(8);
    for (const p of [...ana.gone, ...ben.gone]) expect(p.y).toBeLessThan(105.5);
  });

  it("nobody walks down the middle: everyone keeps a little to the right, each by their own habit", () => {
    const ways = ["ana", "ben", "cy", "dee", "eli"].map((id) => { const one = east(id, 100); walkOut([one], {}, 3000); return one.at.y - 100; });
    for (const y of ways) { expect(y).toBeGreaterThan(0); expect(y).toBeLessThan(6); }
    expect(new Set(ways.map((y) => y.toFixed(1))).size).toBeGreaterThan(1);
  });

  it("and comes off it to stand where they were going", () => {
    const ana = east("ana", 100);
    walkOut([ana, new Pedestrian("ben", { x: 262, y: 104 }, null)]);
    const steps = ana.gone.slice(1).map((p, i) => Math.hypot(p.x - ana.gone[i].x, p.y - ana.gone[i].y));
    expect(Math.max(...steps)).toBeLessThan(4);
    expect(Math.hypot(ana.at.x - 280, ana.at.y - 100)).toBeLessThan(0.5);
  });
});
