import { describe, expect, it, vi } from "vitest";
import seasons from "./seasons.json";

vi.mock("phaser", () => ({ default: {} }));

import { SEASONS, lutFor, remapPixels, seasonForDate } from "./seasonPalette";

const word = (hex: string, alpha = 255) => {
  const v = parseInt(hex.slice(1), 16);
  return (((alpha << 24) | ((v & 255) << 16) | (v & 0xff00) | (v >> 16)) >>> 0);
};

describe("season palette", () => {
  it("follows the calendar", () => {
    expect(seasonForDate("2026-04-16")).toBe("spring");
    expect(seasonForDate("2026-11-03")).toBe("autumn");
    expect(seasonForDate("2026-01-20")).toBe("winter");
    expect(seasonForDate(undefined)).toBe("summer");
  });

  it("remaps exactly, keeps alpha, and leaves unknown and empty pixels alone", () => {
    const [from, to] = seasons.seasons.spring[0] as [string, string];
    const px = new Uint32Array([word(from), word(from, 96), word("#010203"), 0]);
    remapPixels(px, lutFor("spring"));
    expect(px[0]).toBe(word(to));
    expect(px[1]).toBe(word(to, 96));
    expect(px[2]).toBe(word("#010203"));
    expect(px[3]).toBe(0);
  });

  it("changes only foliage between seasons", () => {
    const size = new Set(SEASONS.map((s) => lutFor(s).size));
    expect(size.size).toBe(1);
    const spring = lutFor("spring");
    const autumn = lutFor("autumn");
    const moved = [...spring].filter(([c, to]) => autumn.get(c) !== to).length;
    expect(moved).toBeGreaterThan(0);
    expect(moved).toBeLessThanOrEqual(seasons.seasons.spring.length);
  });
});
