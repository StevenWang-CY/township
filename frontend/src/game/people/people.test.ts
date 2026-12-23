import { describe, expect, it } from "vitest";
import { Actor, gestureLength } from "./acting";
import { HURRY, WALK_SPEED, Walk, facingOf, paceFor, roundCorners } from "./gait";
import { BOTTOMS, CLOTH_COLORS, DEFAULT_LOOK, HAIR_COLORS, HAIR_STYLES, HEADWEAR, PROPS, TOPS, deriveLook, lookKey, parseLook } from "./look";
import { FEET_Y, FRAME_H, FRAME_W, Grid, paintFrame, writeFrame } from "./painter";
import { CLOTH, HAIR, SKIN, SLOT, paletteFor, type Slot } from "./palette";
import { POSES, WALK_FRAMES, cycleLength, poseAt, poseFrames, walkPose, type PoseName, type View } from "./poses";

const VIEWS: View[] = ["down", "up", "side"];

describe("looks", () => {
  it("reads authored looks field by field and never loses a resident to a typo", () => {
    const look = parseLook({ skin: 99, hair: "mohawk", top: "scrubs", topColor: "teal", eyewear: true });
    expect(look).toMatchObject({ skin: 8, hair: DEFAULT_LOOK.hair, top: "scrubs", topColor: "teal", eyewear: true });
    expect(parseLook("nurse")).toBeNull();
    expect(parseLook(null)).toBeNull();
  });

  it("derives a stable, varied person for packages without a cast", () => {
    expect(deriveLook("maya-brooks")).toEqual(deriveLook("maya-brooks"));
    const crowd = Array.from({ length: 60 }, (_, i) => lookKey(deriveLook(`resident-${i}`)));
    expect(new Set(crowd).size).toBeGreaterThan(57);
    expect(deriveLook("n", { occupation: "Registered nurse" }).top).toBe("scrubs");
    expect(deriveLook("n", { occupation: "Retired nurse", age: 81 })).toMatchObject({ elder: true });
    // Cultural or religious dress is authored by a persona, never guessed.
    const guessed = Array.from({ length: 400 }, (_, i) => deriveLook(`x${i}`).headwear);
    for (const hat of ["kippah", "headscarf", "turban"]) expect(guessed).not.toContain(hat);
  });
});

describe("painter", () => {
  const grid = new Grid();
  const rows = () => {
    let top = FRAME_H;
    let bottom = -1;
    let left = FRAME_W;
    let right = -1;
    for (let y = 0; y < FRAME_H; y++) for (let x = 0; x < FRAME_W; x++) if (grid.get(x, y)) {
      top = Math.min(top, y); bottom = Math.max(bottom, y); left = Math.min(left, x); right = Math.max(right, x);
    }
    return { top, bottom, left, right };
  };

  it("keeps every option, in every pose and view, inside the frame with room for the outline", () => {
    const looks = [
      ...HAIR_STYLES.map((hair) => ({ ...DEFAULT_LOOK, hair, height: "tall" as const, build: "broad" as const })),
      ...HEADWEAR.map((headwear) => ({ ...DEFAULT_LOOK, headwear, height: "tall" as const })),
      ...TOPS.map((top) => ({ ...DEFAULT_LOOK, top, build: "broad" as const })),
      ...BOTTOMS.map((bottom) => ({ ...DEFAULT_LOOK, bottom, height: "short" as const })),
      ...PROPS.map((prop) => ({ ...DEFAULT_LOOK, prop, elder: true })),
    ];
    const poses = [...Object.keys(POSES), "walk"] as PoseName[];
    // The grid refuses texels outside the outline's margin: count those. A
    // foot stepping towards us may land one row below the other.
    class Strict extends Grid {
      lost = 0;
      override set(x: number, y: number, ...paint: [Slot, number?]): void {
        if (x < 1 || y < 1 || x >= FRAME_W - 1 || y > FEET_Y) this.lost++;
        super.set(x, y, ...paint);
      }
    }
    const strict = new Strict();
    const cut = new Set<string>();
    for (const look of looks) for (const pose of poses) for (const view of VIEWS) {
      for (let i = 0; i < poseFrames(pose); i++) {
        strict.lost = 0;
        paintFrame(strict, look, view, poseAt(pose, i, view, look.elder));
        if (strict.lost > 0) cut.add(`${[look.hair, look.headwear, look.top, look.bottom, look.prop, look.height, look.build].join("/")} ${pose} ${view}`);
      }
    }
    expect([...cut]).toEqual([]);
  });

  it("stands people about as tall as a door, feet on the origin row", () => {
    paintFrame(grid, DEFAULT_LOOK, "down", {});
    const box = rows();
    expect(box.bottom).toBe(FEET_Y - 1);
    expect(box.bottom - box.top + 1).toBeGreaterThanOrEqual(27);
    expect(box.bottom - box.top + 1).toBeLessThanOrEqual(30);
  });

  it("gives every painted material a colour, and outlines the silhouette", () => {
    const out = new Uint8ClampedArray(FRAME_W * FRAME_H * 4);
    for (const look of [DEFAULT_LOOK, { ...DEFAULT_LOOK, headwear: "headscarf" as const, prop: "tote" as const, facialHair: "beard" as const }]) {
      const palette = paletteFor(look);
      for (const view of VIEWS) {
        out.fill(0);
        paintFrame(grid, look, view, poseAt("talk", 0, view, false));
        writeFrame(grid, palette, out, FRAME_W, 0, 0);
        for (let i = 0; i < grid.px.length; i++) if (grid.px[i]) expect(out[i * 4 + 3]).toBe(255);
        expect(out.filter((_, i) => i % 4 === 3 && out[i] === 255).length).toBeGreaterThan(grid.px.filter(Boolean).length);
      }
    }
  });

  it("has a ramp for every colour a look may name", () => {
    for (const c of CLOTH_COLORS) expect(CLOTH[c]).toHaveLength(3);
    for (const c of HAIR_COLORS) expect(HAIR[c]).toHaveLength(3);
    expect(SKIN).toHaveLength(8);
    expect(Math.max(...Object.values(SLOT)) * 4 + 3).toBeLessThan(256);
  });
});

describe("gait", () => {
  it("plants each foot for half the cycle, travelling exactly as far as the ground", () => {
    for (const elder of [false, true]) {
      const step = cycleLength(elder) / WALK_FRAMES;
      for (let i = 0; i < 4; i++) {
        const a = walkPose(i, "side", elder).near!;
        const b = walkPose(i + 1, "side", elder).near!;
        if (a.lift === 0 && b.lift === 0) expect(a.x - b.x).toBeCloseTo(step, 5);
      }
    }
  });

  it("eases away, cruises, and arrives exactly on the goal", () => {
    const walk = new Walk({ x: 0, y: 0 }, [{ x: 120, y: 0 }, { x: 120, y: 60 }], WALK_SPEED);
    let peak = 0;
    let first = 0;
    let ms = 0;
    while (!walk.done && ms < 20_000) {
      const d = walk.step(16);
      if (ms === 0) first = d;
      peak = Math.max(peak, walk.currentSpeed);
      ms += 16;
    }
    expect(walk.position).toEqual({ x: 120, y: 60 });
    expect(first).toBeLessThan(WALK_SPEED * 0.016 * 0.5);
    expect(peak).toBeCloseTo(WALK_SPEED, 0);
    expect(ms).toBeGreaterThan((160 / WALK_SPEED) * 1000);
  });

  it("arrives at the same time at sixty frames a second, at three, and at four times the speed", () => {
    const run = (frame: number) => {
      const walk = new Walk({ x: 0, y: 0 }, [{ x: 220, y: 0 }, { x: 220, y: 90 }], WALK_SPEED);
      let t = 0;
      while (!walk.done) { walk.step(frame); t += frame; }
      return t;
    };
    expect(Math.abs(run(1000 / 3) - run(1000 / 60))).toBeLessThan(400);
    expect(Math.abs(run(1000) - run(1000 / 60))).toBeLessThan(1050);
  });

  it("rounds a corner without leaving it, and turns once", () => {
    const pts = roundCorners({ x: 0, y: 0 }, [{ x: 60, y: 0 }, { x: 60, y: 60 }]);
    for (const p of pts) {
      expect(p.x).toBeLessThanOrEqual(60);
      expect(p.y).toBeGreaterThanOrEqual(0);
      expect(Math.min(Math.abs(p.y), Math.abs(p.x - 60))).toBeLessThan(2.6);
    }
    const walk = new Walk({ x: 0, y: 0 }, [{ x: 60, y: 0 }, { x: 60, y: 60 }], 50);
    const seen = [walk.facing];
    while (!walk.done) { walk.step(16); if (walk.facing !== seen[seen.length - 1]) seen.push(walk.facing); }
    expect(seen).toEqual(["right", "down"]);
  });

  it("hurries the late, within reason, and never dawdles the early", () => {
    expect(paceFor(300, 50)).toBe(50);
    expect(paceFor(100, 50, 60_000)).toBe(50);
    expect(paceFor(300, 50, 4500)).toBeGreaterThan(65);
    expect(paceFor(900, 50, 1000)).toBe(50 * HURRY);
  });

  it("keeps its facing on a diagonal", () => {
    expect(facingOf(1, 1, "left")).toBe("left");
    expect(facingOf(1, 0.2)).toBe("right");
    expect(facingOf(0, -1)).toBe("up");
  });
});

describe("acting", () => {
  it("steps by ground covered, not by the clock", () => {
    const a = new Actor("maria-santos");
    const seen = new Set<number>();
    for (let i = 0; i < 50; i++) seen.add(a.step(16, 0, true).index);
    expect(seen.size).toBe(1);
    for (let i = 0; i < 50; i++) seen.add(a.step(16, 1, true).index);
    expect(seen.size).toBe(WALK_FRAMES);
  });

  it("plays a gesture once, then returns to its stance", () => {
    const a = new Actor("tom-kowalski");
    a.setStance("fold");
    a.gesture("nod");
    expect(a.step(16, 0, false).pose).toBe("nod");
    a.step(gestureLength("nod"), 0, false);
    expect(a.isGesturing()).toBe(false);
    expect(a.step(16, 0, false).pose).toBe("fold");
  });

  it("moves its mouth while speaking and stops when the line ends", () => {
    const a = new Actor("carlos-restrepo");
    a.speak(true);
    const frames = new Set<string>();
    for (let i = 0; i < 300; i++) { const f = a.step(16, 0, false); frames.add(`${f.pose}${f.index}`); }
    expect(frames.size).toBeGreaterThan(3);
    a.speak(false);
    expect(a.step(16, 0, false).pose).toBe("idle");
  });

  it("blinks now and then, out of step with the neighbours, and repeats exactly", () => {
    const blinks = (id: string) => {
      const a = new Actor(id);
      const at: number[] = [];
      for (let t = 0; t < 30_000; t += 16) { const f = a.step(16, 0, false); if (f.pose === "idle" && f.index === 2) at.push(t); }
      return at;
    };
    const a = blinks("a");
    expect(a.length).toBeGreaterThan(5);
    expect(a).toEqual(blinks("a"));
    expect(a).not.toEqual(blinks("b"));
  });

  it("holds perfectly still when motion is reduced", () => {
    const a = new Actor("a");
    a.still = true;
    a.gesture("cheer");
    const seen = new Set<string>();
    for (let t = 0; t < 12_000; t += 50) { const f = a.step(50, 0, false); seen.add(`${f.pose}${f.index}`); }
    expect([...seen]).toEqual(["idle0"]);
  });
});
