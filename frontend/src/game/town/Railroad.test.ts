import { describe, expect, it, vi } from "vitest";
import type Phaser from "phaser";

vi.mock("../SceneAmbience", () => ({ ensureLampTexture: () => null }));

const { Railroad, gettingOff, pullInMs, pullOutMs, pulledOut, stillToCome } = await import("./Railroad.ts");

/** A train of two standing against the west edge, 288 px long on the map. */
function station() {
  const image = (x: number) => {
    const at = { x, visible: true, width: 160, height: 64, depth: 800, isCropped: false, crop: [0, 160] };
    return Object.assign(at, {
      setX: (v: number) => { at.x = v; return at; }, setVisible: (v: boolean) => { at.visible = v; return at; }, setTint: () => at,
      setCrop: (from?: number, _y?: number, w?: number) => { at.isCropped = from !== undefined; at.crop = [from ?? 0, (from ?? 0) + (w ?? 160)]; return at; },
    }) as unknown as Phaser.GameObjects.Image;
  };
  const coaches = [48, 208].map((x) => ({ image: image(x), stamp: "coach", x, y: 704 }));
  const light = { map: { add: (l: object) => ({ ...l }), touch: () => {}, remove: () => {} } } as never;
  const seen: string[] = [];
  const line = new Railroad({} as Phaser.Scene, light, coaches, {
    land: 1200, rng: () => 0.5,
    footing: (p) => (p.x > 32 ? { x: p.x, y: 632 } : null), keepOff: () => () => {},
    onIn: (doors, people) => seen.push(`in ${people} by ${doors.length}`),
    onCall: () => seen.push("call"),
  });
  const run = (ms: number, hour = 9, step = 50) => { for (let t = 0; t < ms; t += step) line.update(step, hour); };
  return { line, coaches, seen, run };
}

describe("a train", () => {
  it("gathers way slowly and comes to rest without a jolt", () => {
    expect(pulledOut(0)).toBe(0);
    expect(pulledOut(pullOutMs(300))).toBeCloseTo(300);
    const all = pullInMs(300);
    expect(stillToCome(all, 300)).toBe(0);
    let last = Infinity;
    let pace = Infinity;
    for (let ms = 0; ms <= all; ms += 50) {
      const left = stillToCome(ms, 300);
      expect(left).toBeLessThanOrEqual(last);
      // Never faster than it was a moment ago: it only ever slows down.
      if (ms > 0) { expect(last - left).toBeLessThanOrEqual(pace + 1e-6); pace = last - left; }
      last = left;
    }
    expect(pace).toBeLessThan(0.2);
  });

  it("stands, calls whoever is waiting, leaves by the near edge, and brings people home", () => {
    const { line, coaches, seen, run } = station();
    run(14_000);
    expect(coaches[0].image.x).toBe(48);
    run(8000);
    expect(seen).toEqual(["call"]);
    expect(coaches[0].image.x).toBeLessThan(48);
    run(9000);
    expect(coaches.every((c) => !c.image.visible)).toBe(true);
    run(65_000, 18);
    expect(coaches.map((c) => c.image.x)).toEqual([48, 208]);
    // The doors off the end of the platform stay shut.
    expect(seen).toEqual(["call", "in 3 by 3"]);
    expect(line.moves).toBe(2);
  });

  it("goes out of sight over the country, not over the page, and not before", () => {
    const { coaches, run } = station();
    const drawn = () => coaches.map(({ image }) => {
      const { crop } = image as unknown as { crop: [number, number] };
      return image.visible ? [image.x - 80 + crop[0], image.x - 80 + crop[1]] : null;
    });
    let last = drawn();
    run(20_000);
    for (let i = 0; i < 400; i++) {
      run(50);
      const now = drawn();
      for (const part of now) if (part) expect(part[0]).toBeGreaterThanOrEqual(-256);
      // What vanished had nothing left to show but its last few pixels.
      now.forEach((part, k) => { const was = last[k]; if (!part && was) expect(was[1]).toBeLessThan(-240); });
      last = now;
    }
    expect(last).toEqual([null, null]);
  });

  it("sleeps at the end of the line", () => {
    const { line, coaches, run } = station();
    run(120_000, 2);
    expect(line.moves).toBe(0);
    run(30_000);
    expect(coaches[0].image.visible).toBe(false);
    // Out when the last hour strikes: it comes in, and stays.
    run(60_000, 23.8);
    expect(coaches[0].image.x).toBe(48);
    run(120_000, 1);
    expect(line.moves).toBe(2);
  });

  it("brings more people home in the evening than at any other hour", () => {
    const by = [6, 8, 11, 14, 17, 19, 22].map(gettingOff);
    expect(Math.max(...by)).toBe(gettingOff(18));
    expect(Math.min(...by)).toBeGreaterThan(0);
  });
});
