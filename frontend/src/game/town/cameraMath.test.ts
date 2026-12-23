import { describe, expect, it } from "vitest";
import { Spring, clampView, clearArea, coverZoom, crispZoom, gathering, glide, headroom, wideZoom } from "./cameraMath";

const WORLD = { width: 1200, height: 800 };

describe("camera springs", () => {
  it("settle identically at any frame rate", () => {
    const run = (hz: number) => {
      const s = new Spring(0);
      for (let i = 0; i < hz * 0.6; i++) s.step(100, 0.2, 1 / hz);
      return s.value;
    };
    expect(run(30)).toBeCloseTo(run(120), 5);
    expect(run(60)).toBeGreaterThan(90);
  });

  it("never overshoot from rest", () => {
    const s = new Spring(0);
    for (let i = 0; i < 400; i++) expect(s.step(50, 0.3, 1 / 60)).toBeLessThanOrEqual(50 + 1e-9);
  });
});

describe("framing", () => {
  it("stands people lower in a low picture, so that their words fit over them, and never off their feet", () => {
    // Any window with room for a card over the middle is left alone.
    expect(headroom(640, 4)).toBe(0);
    expect(headroom(297, 2)).toBe(0);
    // A phone on its side: their crowns come down far enough for two lines.
    const down = headroom(200, 1.5);
    expect(100 + (down - 9) * 1.5).toBeGreaterThanOrEqual(116);
    expect(100 + (down + 30) * 1.5).toBeLessThanOrEqual(200);
    // Too low for both: they keep their feet, and the card goes beside them.
    expect(70 + (headroom(140, 1.5) + 30) * 1.5).toBeLessThanOrEqual(140);
    expect(headroom(60, 1.5)).toBe(0);
  });

  it("rests on whole device pixels, with half steps only on dense screens", () => {
    expect(crispZoom(1.4, 1)).toBe(1);
    expect(crispZoom(2.6, 1)).toBe(3);
    expect(crispZoom(2.6, 2)).toBe(2.5);
    expect(crispZoom(0.4, 2)).toBe(1);
  });

  it("shows the same town at 1x and 2x density", () => {
    const at = (dpr: number) => wideZoom(WORLD, { width: 1440 * dpr, height: 880 * dpr }, dpr) / dpr;
    expect(at(1)).toBe(at(2));
  });

  it("fills a title page of any shape with town, on whole device pixels", () => {
    for (const [width, height] of [[1920, 915], [1440, 735], [1280, 555], [1024, 600], [390, 690], [360, 490]]) {
      for (const dpr of [1, 2, 3]) {
        const zoom = coverZoom(WORLD, { width: width * dpr, height: height * dpr }, dpr);
        expect(zoom * WORLD.width).toBeGreaterThanOrEqual(width * dpr);
        expect(zoom * WORLD.height).toBeGreaterThanOrEqual(height * dpr);
        expect(zoom).toBe(crispZoom(zoom, dpr));
      }
    }
  });

  it("keeps the subject clear of the interface", () => {
    const clear = clearArea({ width: 1440, height: 828 }, { top: 0, right: 380, bottom: 90, left: 0 });
    expect(clear).toEqual({ x: 0, y: 0, width: 1060, height: 738 });
  });

  it("centres a view wider than the town and clamps a closer one to the land", () => {
    const clear = { width: 1600, height: 1000 };
    expect(clampView({ x: 0, y: 0, zoom: 1 }, WORLD, clear, 20)).toEqual({ x: 600, y: 400, zoom: 1 });
    const close = clampView({ x: 0, y: 0, zoom: 4 }, WORLD, clear, 20);
    expect(close.x).toBe(200 - 20);
    expect(close.y).toBe(125 - 20);
  });
});

describe("gliding", () => {
  it("starts and ends where it should and pulls back on the way", () => {
    const a = { x: 100, y: 100, zoom: 4 };
    const b = { x: 1000, y: 600, zoom: 4 };
    const g = glide(a, b, 1000);
    expect(g.at(0)).toEqual(a);
    expect(g.at(1)).toEqual(b);
    const mid = g.at(0.5);
    expect(mid.zoom).toBeLessThan(3);
    expect(mid.x).toBeGreaterThan(a.x);
    expect(mid.x).toBeLessThan(b.x);
  });

  it("travels at an even visual pace", () => {
    const g = glide({ x: 0, y: 0, zoom: 2 }, { x: 800, y: 0, zoom: 4 }, 1000);
    const speeds: number[] = [];
    for (let t = 0.05; t < 0.95; t += 0.05) {
      const p = g.at(t);
      const q = g.at(t + 0.01);
      const w = 1000 / p.zoom;
      speeds.push(Math.hypot((q.x - p.x) / w * 1.25 * 1.25, Math.log(q.zoom / p.zoom)));
    }
    expect(Math.max(...speeds) / Math.min(...speeds)).toBeLessThan(2.2);
  });

  it("zooms in place when nothing moves", () => {
    const g = glide({ x: 5, y: 5, zoom: 2 }, { x: 5, y: 5, zoom: 4 }, 500);
    expect(g.at(0.5).zoom).toBeCloseTo(Math.sqrt(8), 5);
  });
});

describe("where to look when there is only room for a street", () => {
  const at = (x: number, y: number, weight = 2) => ({ x, y, weight });

  it("is with the most people, whoever is off alone", () => {
    expect(gathering([at(100, 100), at(800, 300), at(840, 340), at(820, 320)], { width: 260, height: 360 })).toEqual({ x: 820, y: 320 });
  });

  it("goes by who is worth looking at, two talking over three passing by", () => {
    const best = gathering([at(100, 100, 4), at(130, 100, 4), at(800, 300, 1), at(820, 300, 1), at(840, 300, 1)], { width: 260, height: 360 });
    expect(best).toEqual({ x: 115, y: 100 });
  });

  it("does not cross town for one person more", () => {
    const people = [at(100, 100), at(120, 100), at(800, 300), at(820, 300), at(840, 300)];
    const room = { width: 260, height: 360 };
    expect(gathering(people, room, { x: 110, y: 120 })).toEqual({ x: 110, y: 100 });
    expect(gathering(people, room, { x: 600, y: 300 })).toEqual({ x: 820, y: 300 });
  });

  it("is nowhere in particular when nobody is out", () => {
    expect(gathering([], { width: 260, height: 360 })).toBeNull();
  });
});
