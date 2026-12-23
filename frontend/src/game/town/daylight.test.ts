import { describe, expect, it } from "vitest";
import type { WeatherKind } from "../../types/messages";
import { daylightAt, paperTint, sunCast } from "./daylight";

const HOURS = Array.from({ length: 24 * 12 }, (_, i) => i / 12);

describe("daylight", () => {
  it("never pops: every five minutes of the day is a small step from the last", () => {
    for (const h of HOURS) {
      const a = daylightAt(h);
      const b = daylightAt(h + 1 / 12);
      for (const c of [0, 1, 2] as const) expect(Math.abs(a.ambient[c] - b.ambient[c])).toBeLessThan(0.07);
      expect(Math.abs(a.lamps - b.lamps)).toBeLessThan(0.09);
    }
  });

  it("is plain at noon, warm at golden hour, and blue with lamps at night", () => {
    expect(daylightAt(12.5)).toMatchObject({ ambient: [1, 1, 1], lamps: 0 });
    const golden = daylightAt(17.5).ambient;
    expect(golden[0]).toBeGreaterThan(golden[2] + 0.2);
    const night = daylightAt(23);
    expect(night.lamps).toBe(1);
    expect(night.ambient[2]).toBeGreaterThan(night.ambient[0] * 1.6);
    expect(night.shadow).toBe(0);
  });

  it("brings the lamps on early in bad weather and softens shadows", () => {
    for (const w of ["cloudy", "rain", "snow", "fog"] as WeatherKind[]) {
      expect(daylightAt(17, w).lamps).toBeGreaterThan(daylightAt(17).lamps);
      expect(daylightAt(12, w).shadow).toBeLessThan(daylightAt(12).shadow);
    }
  });

  it("swings shadows from west to east, shortest across at midday", () => {
    expect(sunCast(7).skew).toBeLessThan(-0.6);
    expect(Math.abs(sunCast(12.5).skew)).toBeLessThan(0.1);
    expect(sunCast(18).skew).toBeGreaterThan(0.6);
    for (const h of HOURS) expect(sunCast(h).length).toBeGreaterThanOrEqual(0.3);
  });

  it("keeps the page a colour a page can be", () => {
    for (const h of HOURS) expect(paperTint(daylightAt(h))).toMatch(/^#[0-9a-f]{6}$/);
  });
});
