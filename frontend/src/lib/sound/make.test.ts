import { describe, expect, it } from "vitest";
import { FOLEY, TAKES } from "./make/foley.ts";
import { tape } from "./make/index.ts";
import { DAYS, MIND } from "./make/notes.ts";
import { integrated, momentary } from "./meter.ts";

const SOUNDS = [
  "outdoors|left", "breeze", "gust", "hum", "leaves|green", "leaves|dry", "rain", "water", "drip|0",
  "robin|dover|0|0", "robin|dover|1|4", "cheep|0", "caw|0", "peep|0", "chirp|0", "murmur|2|1", "bell", "horn", "rolling", "tyres", "engine",
  ...FOLEY.map((name) => `foley|${name}|0`), ...MIND.map((n) => `bar|${n.freq}`),
];
/** Faded in and out as they are played: how they begin and end is nobody's business. */
const TAPES = new Set(["breeze", "gust", "hum", "leaves|green", "leaves|dry", "rain", "water"]);
/** Run round and round. */
const LOOPS = new Set(["tyres", "engine"]);

const peak = (x: Float32Array): number => x.reduce((top, v) => Math.max(top, Math.abs(v)), 0);

describe("making sounds", () => {
  it.each(SOUNDS)("%s: finite, clear of clipping, and no click at the end", (name) => {
    const { samples, rate } = tape(name);
    expect(samples.length / rate).toBeGreaterThan(0.05);
    expect(samples.every(Number.isFinite)).toBe(true);
    const top = peak(samples);
    expect(top).toBeGreaterThan(0.005);
    expect(top).toBeLessThan(0.75);
    if (TAPES.has(name)) return;
    if (LOOPS.has(name)) {
      // The seam is no bigger a step than any other in the loop.
      let step = 0;
      for (let i = 1; i < samples.length; i++) step = Math.max(step, Math.abs(samples[i] - samples[i - 1]));
      expect(Math.abs(samples[0] - samples[samples.length - 1])).toBeLessThanOrEqual(step);
    } else {
      expect(Math.abs(samples[samples.length - 1])).toBeLessThan(top * 0.02);
      expect(Math.abs(samples[0])).toBeLessThan(top * 0.05);
    }
  }, 30_000);

  it("makes the same sound from the same name, and a new one from a new name", () => {
    expect(tape("foley|door|1").samples).toEqual(tape("foley|door|1").samples);
    expect(tape("robin|dover|0|3").samples).toEqual(tape("robin|dover|0|3").samples);
    for (let i = 1; i < TAKES; i++) expect(tape(`foley|step-pavement|${i}`).samples).not.toEqual(tape("foley|step-pavement|0").samples);
    expect(tape("robin|montclair|0|3").samples).not.toEqual(tape("robin|dover|0|3").samples);
  });

  it("brings every bed and call to the loudness the mix expects", () => {
    for (const name of ["breeze", "hum", "rain"]) { const t = tape(name); expect(integrated(t.samples, t.rate)).toBeCloseTo(-30, 1); }
    for (const name of ["robin|dover|0|0", "peep|0", "caw|0", "bell", "murmur|0|0"]) { const t = tape(name); expect(momentary(t.samples, t.rate)).toBeCloseTo(-30, 1); }
  }, 30_000);

  it("keeps hands and feet soft: nothing near the loudness of a voice", () => {
    for (const name of FOLEY) {
      const { samples, rate } = tape(`foley|${name}|0`);
      expect(momentary(samples, rate)).toBeLessThan(-32);
    }
  }, 30_000);

  it("knows only four notes, none of which makes a chord major or minor", () => {
    const semitone = (f: number) => Math.round(12 * Math.log2(f / 440) + 69) % 12;
    const [B, Cs, E, Fs] = [11, 1, 4, 6];
    const used = new Set([...MIND, ...DAYS.flat()].map((n) => semitone(n.freq)));
    expect([...used].every((n) => [B, Cs, E, Fs].includes(n))).toBe(true);
    for (const day of DAYS) {
      const notes = day.map((n) => semitone(n.freq));
      const root = notes[0];
      expect(notes.map((n) => (n - root + 12) % 12)).not.toContain(4);
      expect(notes.map((n) => (n - root + 12) % 12)).not.toContain(3);
    }
  });

  it("refuses a name nobody has a recipe for", () => {
    expect(() => tape("fanfare")).toThrow(/fanfare/);
  });
});

describe("the meter", () => {
  it("reads a full-scale tone as BS.1770 says it should", () => {
    const rate = 48000;
    const tone = Float32Array.from({ length: rate * 3 }, (_, i) => Math.sin((2 * Math.PI * 997 * i) / rate));
    // One channel at full scale: -3.01 LUFS.
    expect(integrated(tone, rate)).toBeCloseTo(-3.01, 1);
    expect(momentary(tone, rate)).toBeCloseTo(-3.01, 1);
  });
});
