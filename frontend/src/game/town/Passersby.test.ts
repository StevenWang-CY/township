import { describe, expect, it, vi } from "vitest";
import type { Walker } from "../testing/street";

vi.mock("phaser", () => ({ default: { Math: { Clamp: (v: number, a: number, b: number) => Math.min(b, Math.max(a, v)) } } }));
vi.mock("../AgentSprite", async () => {
  const street = await import("../testing/street");
  class AgentSprite extends street.Walker {
    alpha = 1;
    private readonly bag = new Map<string, unknown>();
    constructor(_: unknown, x: number, y: number, who: { id: string }) { super(who.id, x, y); }
    setPathResolver() {}
    setVisible(on: boolean) { this.visible = on; return this; }
    setAlpha(a: number) { this.alpha = a; return this; }
    setPosition(x: number, y: number) { Object.assign(this, { x, y }); return this; }
    getData(key: string) { return this.bag.get(key); }
    setData(key: string, value: unknown) { this.bag.set(key, value); return this; }
    destroy() { this.active = false; }
  }
  return { AgentSprite };
});
const { Clock } = await import("../testing/street");
const { Passersby } = await import("./Passersby");

interface Fade { targets: object; left: number; then?: () => void }

interface At { x: number; y: number }

/** `platform` is where people wait for the train, and `you` whoever stands about. */
function streetWith({ ways = [{ x: 52, y: 400 }, { x: 1148, y: 400 }, { x: 600, y: 52 }], platform = null as At | null, you = null as At | null } = {}) {
  const clock = new Clock();
  let fades: Fade[] = [];
  const tweens = {
    killTweensOf: (who: object) => { fades = fades.filter((f) => f.targets !== who); },
    add: (f: { targets: object; duration: number; onComplete?: () => void }) => { fades.push({ targets: f.targets, left: f.duration, then: f.onComplete }); },
  };
  const near = (a: { x: number; y: number } | null, x: number, y: number, r: number) => a !== null && Math.hypot(a.x - x, a.y - y) < r;
  const strangers: InstanceType<typeof Passersby> = new Passersby(
    { time: clock.time, tweens } as never,
    { ways: () => ways, waysFrom: () => ways, landmarks: platform ? [{ name: "Station" }] : [], doors: new Map(), route: () => null, isFooting: () => true, spots: { spotsOf: () => (platform ? [platform] : []), release() {}, reserve: () => platform && { ...platform, overflow: false } } } as never,
    "dover", 60_000,
    (x, y, r, except) => near(you, x, y, r) || strangers.bodies.some((b) => b !== except && b.active && (near(b, x, y, r) || near(b.getReservedTarget(), x, y, r))),
  );
  const seen = new Set<Walker>();
  const run = (ms: number) => clock.run(ms, (frame) => {
    for (const f of fades) f.left -= frame;
    const over = fades.filter((f) => f.left <= 0);
    fades = fades.filter((f) => f.left > 0);
    for (const f of over) f.then?.();
    for (const b of [...strangers.bodies] as unknown as Walker[]) { seen.add(b); b.tick(frame); }
  });
  return { strangers, run, seen };
}

describe("strangers", () => {
  it("get off the train by a door each, and are in town before long", () => {
    const { strangers, run } = streetWith();
    strangers.start();
    strangers.bodies.length = 0;
    for (let train = 0; train < 3; train++) {
      strangers.alight([{ x: 176, y: 632 }, { x: 240, y: 632 }], 3);
      expect(strangers.bodies).toHaveLength(2);
      run(4000);
      expect(strangers.bodies.every((b) => b.visible)).toBe(true);
      run(120_000);
      expect(strangers.bodies, "they went where they were going").toHaveLength(0);
    }
  });

  it("wait for the train, and not on top of somebody who is standing there", () => {
    const platform = { x: 300, y: 500 };
    /** How long anybody stood still on the platform, in two minutes. */
    const waits = (you: At | null) => {
      const { strangers, run } = streetWith({ platform, you });
      strangers.start();
      let still = 0;
      for (let t = 0; t < 120_000; t += 500) {
        run(500);
        for (const b of strangers.bodies as unknown as Walker[]) if (b.visible && !b.isWalking() && Math.hypot(b.x - platform.x, b.y - platform.y) < 5) still += 500;
      }
      return still;
    };
    expect(waits(null)).toBeGreaterThan(3000);
    expect(waits({ x: 310, y: 508 })).toBe(0);
  });

  it("are all somewhere else in the morning", () => {
    const { strangers, run, seen } = streetWith();
    for (let night = 0; night < 60; night++) {
      strangers.start();
      run(40_000 + (night * 1370) % 9000);
      strangers.nightfall();
      run(30_000);
    }
    expect(seen.size).toBeGreaterThan(60);
    expect([...seen].filter((b) => b.active)).toEqual([]);
  });
});
