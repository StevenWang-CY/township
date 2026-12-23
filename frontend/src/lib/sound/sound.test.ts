import { describe, expect, it } from "vitest";
import { DEFAULT_VOLUME, DUCK, gainOf, LIFT, UNDER_CARD, UNDER_VOICE } from "./desk.ts";
import { db } from "./dsp.ts";
import { Sound } from "./index.ts";
import { MIND } from "./make/notes.ts";
import { Scape } from "./scape.ts";
import { asContext, blankTape, FakeContext, FakeHost, type FakeParam, type Played } from "./testing/fakeAudio.ts";
import type { Scene } from "./types.ts";

const MORNING: Scene = { hour: 7.5, season: "spring", weather: "clear", town: "dover", closeness: 0.4 };
const CHURCH = { water: [], homes: [], trees: [{ x: 300, y: 300 }, { x: 900, y: 500 }], church: { x: 800, y: 240 }, station: { x: 170, y: 600 } };
const VIEW = { x: 0, y: 0, width: 1200, height: 800 };

const BEDS = ["breeze", "gust", "hum", "leaves|green", "leaves|dry", "rain", "water"];

/** A town heard for a while, straight from the scape. */
function hear(scene: Scene, seconds: number, each?: (scape: Scape, t: number) => void) {
  const ctx = new FakeContext();
  const scape = new Scape(asContext(ctx), blankTape);
  let next = 0;
  for (let t = 0; t < seconds; t += 0.05) {
    ctx.currentTime = t;
    scape.scene(scene);
    each?.(scape, t);
    if (t + 1e-9 >= next) next = t + scape.turn();
  }
  const tapes = new Set<Float32Array | undefined>(BEDS.map((name) => scape.shelf.get(name)?.getChannelData(0)));
  return { ctx, scape, once: ctx.played.filter((p) => !tapes.has(p.samples)), beds: ctx.played.filter((p) => tapes.has(p.samples)) };
}
const print = (p: Played) => `${p.at.toFixed(4)}|${p.speed.toFixed(4)}|${p.gain.toFixed(4)}|${p.samples.length}`;
/** Which sound a booking was, by its samples. */
const same = (scape: Scape, name: string, p: Played) => scape.shelf.get(name)?.getChannelData(0) === p.samples;

describe("when the town may be heard", () => {
  it("makes no context and no sound until somebody asks", () => {
    const host = new FakeHost();
    const sound = new Sound(host);
    host.click();
    sound.scene(MORNING);
    sound.cue("door");
    sound.speaking(true);
    sound.track("car", "a", 10, 10);
    host.pass(3);
    expect(host.contexts).toHaveLength(0);
    expect(sound.snapshot()).toEqual({ on: false, volume: DEFAULT_VOLUME, waiting: false });
  });

  it("starts one context on the click that asks, and never a second", async () => {
    const host = new FakeHost();
    const sound = new Sound(host);
    host.isTouched = true;
    sound.enable();
    expect(host.contexts).toHaveLength(1);
    host.pass(4, () => sound.scene(MORNING));
    expect(host.contexts[0].played.length).toBeGreaterThan(3);
    sound.disable();
    host.pass(2);
    await Promise.resolve();
    expect(host.contexts[0].state).toBe("suspended");
    sound.enable();
    await Promise.resolve();
    expect(host.contexts).toHaveLength(1);
    expect(host.contexts[0].state).toBe("running");
  });

  it("remembers the choice, but waits for a gesture before acting on it", () => {
    const host = new FakeHost();
    host.memory = JSON.stringify({ on: true, volume: 0.35 });
    const sound = new Sound(host);
    expect(sound.snapshot()).toEqual({ on: true, volume: 0.35, waiting: true });
    sound.enable();
    host.pass(1, () => sound.scene(MORNING));
    expect(host.contexts).toHaveLength(0);
    host.click();
    expect(host.contexts).toHaveLength(1);
    expect(sound.snapshot().waiting).toBe(false);
    sound.volume(0.8);
    sound.disable();
    expect(JSON.parse(host.memory!)).toEqual({ on: false, volume: 0.8 });
  });

  it("pressed while it waits, the button starts the sound instead of refusing it", () => {
    const host = new FakeHost();
    host.memory = JSON.stringify({ on: true, volume: 0.6 });
    const sound = new Sound(host);
    host.isTouched = true;
    sound.toggle();
    expect(sound.snapshot()).toMatchObject({ on: true, waiting: false });
    sound.toggle();
    expect(sound.snapshot().on).toBe(false);
  });

  it("turned all the way down, the button brings the town back up", () => {
    const host = new FakeHost();
    const sound = new Sound(host);
    host.click();
    sound.enable();
    sound.volume(0);
    expect(sound.snapshot()).toMatchObject({ on: true, volume: 0 });
    sound.toggle();
    expect(sound.snapshot()).toEqual({ on: true, volume: DEFAULT_VOLUME, waiting: false });
    const desk = (sound as unknown as { scape: Scape }).scape.desk as unknown as { volume: GainNode };
    expect((desk.volume.gain as unknown as FakeParam).goal).toBeCloseTo(gainOf(DEFAULT_VOLUME), 6);
    // And off, and on again from nothing.
    sound.volume(0);
    sound.disable();
    sound.toggle();
    expect(sound.snapshot()).toMatchObject({ on: true, volume: DEFAULT_VOLUME });
  });

  it("shrugs off a damaged memory", () => {
    for (const memory of ["", "{", "7", "[]", JSON.stringify({ on: "yes", volume: "loud" }), JSON.stringify({ volume: 40 })]) {
      const host = new FakeHost();
      host.memory = memory;
      const { on, volume } = new Sound(host).snapshot();
      expect(on).toBe(false);
      expect(volume).toBeGreaterThanOrEqual(0);
      expect(volume).toBeLessThanOrEqual(1);
    }
  });

  it("sleeps with the tab and drops, not queues, what happens meanwhile", async () => {
    const host = new FakeHost();
    const sound = new Sound(host);
    host.click();
    sound.enable();
    host.pass(4, () => sound.scene(MORNING));
    const [ctx] = host.contexts;
    host.show(false);
    host.pass(1);
    await Promise.resolve();
    expect(ctx.state).toBe("suspended");
    const before = ctx.played.length;
    for (let i = 0; i < 40; i++) { sound.cue("door"); sound.cue("mind"); sound.cue("step"); }
    host.pass(30, () => { sound.scene(MORNING); sound.cue("news"); });
    expect(ctx.played.length).toBe(before);
    host.show(true);
    await Promise.resolve();
    expect(ctx.state).toBe("running");
    const back = ctx.currentTime;
    host.pass(0.4, () => sound.scene(MORNING));
    // What starts now is the hour's own; no pile of doors and notes.
    expect(ctx.played.slice(before).filter((p) => p.at < back + 0.4).length).toBeLessThan(8);
  });

  it("hears the first page turn when one press asks for the sound and begins the story", () => {
    const heard = (late: number) => {
      const host = new FakeHost();
      host.sleepy = true;
      host.isTouched = true;
      const sound = new Sound(host);
      sound.enable();
      for (const name of ["day", "door", "mind"] as const) sound.cue(name);
      host.pass(late);
      host.contexts[0].wake();
      const lasting = (seconds: number) => host.contexts[0].played.filter((p) => p.seconds === seconds).length;
      return { notes: lasting(3), hands: lasting(0.5) };
    };
    // Four notes and a sheet of paper. Not the door, nor the phrase.
    expect(heard(0.3)).toEqual({ notes: 4, hands: 1 });
    expect(heard(3)).toEqual({ notes: 0, hands: 0 });
  });

  it("takes up again after a phone call, at the next touch", async () => {
    const host = new FakeHost();
    const sound = new Sound(host);
    host.click();
    sound.enable();
    const [ctx] = host.contexts;
    await ctx.suspend();
    const before = ctx.played.length;
    sound.cue("door");
    expect(ctx.played.length).toBe(before);
    host.click();
    await Promise.resolve();
    expect(ctx.state).toBe("running");
  });

  it("goes quiet when the town is no longer on screen", () => {
    const ctx = new FakeContext();
    const scape = new Scape(asContext(ctx), blankTape);
    const layers = (scape as unknown as { strips: Record<string, { input: { gain: FakeParam } }> }).strips;
    const loudest = () => Math.max(...Object.values(layers).map((l) => l.input.gain.goal));
    for (let t = 0; t < 5; t += 0.2) { ctx.currentTime = t; scape.scene(MORNING); scape.turn(); }
    expect(loudest()).toBeGreaterThan(0.05);
    const heard = ctx.played.length;
    for (let t = 5; t < 12; t += 0.2) { ctx.currentTime = t; scape.turn(); }
    expect(loudest()).toBe(0);
    const late = ctx.played.slice(heard).filter((p) => p.bookedAt > 7.5);
    expect(late).toHaveLength(0);
  });
});

describe("the schedule", () => {
  it("never books the past, and never far ahead except to finish a phrase", () => {
    for (const scene of [MORNING, { ...MORNING, hour: 21 }, { ...MORNING, weather: "rain" as const }]) {
      const { once } = hear(scene, 40);
      expect(once.length).toBeGreaterThan(10);
      for (const p of once) {
        expect(p.at).toBeGreaterThanOrEqual(p.bookedAt);
        expect(p.at - p.bookedAt).toBeLessThan(14);
      }
    }
  });

  it("is the same morning twice in the same town, and another one next door", () => {
    const one = hear(MORNING, 45).once.map(print);
    expect(hear(MORNING, 45).once.map(print)).toEqual(one);
    expect(hear({ ...MORNING, town: "montclair" }, 45).once.map(print)).not.toEqual(one);
  });

  it("never settles into a loop", () => {
    const { once } = hear(MORNING, 180);
    expect(once.length).toBeGreaterThan(80);
    const starts = once.map((p) => p.at).sort((a, b) => a - b);
    const gaps = starts.slice(1).map((t, i) => t - starts[i]);
    const mean = gaps.reduce((s, g) => s + g, 0) / gaps.length;
    const spread = Math.sqrt(gaps.reduce((s, g) => s + (g - mean) ** 2, 0) / gaps.length);
    expect(spread / mean).toBeGreaterThan(0.7);
    // No stretch of six events comes back with the same rhythm.
    const words = new Map<string, number>();
    for (let i = 0; i + 6 <= gaps.length; i++) {
      const key = gaps.slice(i, i + 6).map((g) => g.toFixed(2)).join(" ");
      words.set(key, (words.get(key) ?? 0) + 1);
    }
    expect(Math.max(...words.values())).toBe(1);
  });

  it("cuts its beds from anywhere, without a hole and without a period", () => {
    const { scape, beds } = hear({ ...MORNING, weather: "rain" }, 120);
    const rain = beds.filter((p) => same(scape, "rain", p)).sort((a, b) => a.at - b.at);
    const ends = rain.map((p) => p.at + p.seconds / p.speed);
    // Two ears, each always covered by at least one piece.
    for (let t = 6; t < 110; t += 0.25) expect(rain.filter((p, i) => p.at <= t && ends[i] > t).length).toBeGreaterThanOrEqual(2);
    expect(new Set(rain.map((p) => (p.seconds / p.speed).toFixed(2))).size).toBeGreaterThan(rain.length * 0.8);
  });

  it("keeps the calendar: robins in April, crows in October, peepers only on spring nights", () => {
    const calls = (scene: Scene, name: string, takes: number) => {
      const { scape, once } = hear(scene, 60);
      return once.filter((p) => Array.from({ length: takes }, (_, i) => i).some((i) => same(scape, `${name}|${i}`, p))).length;
    };
    expect(calls(MORNING, "robin|dover|0", 10)).toBeGreaterThan(10);
    expect(calls({ ...MORNING, season: "autumn" }, "robin|dover|0", 10)).toBe(0);
    expect(calls({ ...MORNING, season: "autumn" }, "caw", 6)).toBeGreaterThan(3);
    expect(calls(MORNING, "caw", 6)).toBe(0);
    expect(calls({ ...MORNING, hour: 12.5 }, "cheep", 8)).toBeGreaterThan(10);
    expect(calls({ ...MORNING, hour: 21 }, "cheep", 8)).toBe(0);
    expect(calls({ ...MORNING, hour: 21 }, "peep", 4)).toBeGreaterThan(200);
    expect(calls({ ...MORNING, hour: 21, season: "autumn" }, "peep", 4)).toBe(0);
    expect(calls({ ...MORNING, hour: 12.5 }, "peep", 4)).toBe(0);
  });

  it("strikes ten, once, on a Sunday at ten, where there is a church", () => {
    const sunday: Scene = { ...MORNING, hour: 10, weekday: "sunday", view: VIEW, places: CHURCH };
    const strokes = (scene: Scene, seconds = 60) => {
      const { scape, once } = hear(scene, seconds);
      return once.filter((p) => same(scape, "bell", p));
    };
    const rung = strokes(sunday);
    expect(rung).toHaveLength(10);
    expect(rung[9].at - rung[0].at).toBeGreaterThan(18);
    expect(strokes({ ...sunday, weekday: "monday" })).toHaveLength(0);
    expect(strokes({ ...sunday, hour: 18 })).toHaveLength(0);
    expect(strokes({ ...sunday, places: { ...CHURCH, church: undefined } })).toHaveLength(0);
  });

  it("runs trains only where there is a station", () => {
    const trains = (scene: Scene) => {
      const { scape, once } = hear(scene, 90);
      return once.filter((p) => same(scape, "rolling", p)).length;
    };
    expect(trains({ ...MORNING, station: true })).toBeGreaterThan(0);
    expect(trains(MORNING)).toBe(0);
    expect(trains({ ...MORNING, hour: 2, station: true })).toBe(0);
  });

  it("hears the trains it can see, each as it moves, and no others", () => {
    const { scape, ctx, once } = hear({ ...MORNING, station: true, trains: 0 }, 60);
    const heard = () => ctx.played.filter((p) => same(scape, "rolling", p)).length;
    expect(once.filter((p) => same(scape, "rolling", p))).toHaveLength(0);
    for (const trains of [1, 2, 2, 3]) {
      scape.scene({ ...MORNING, station: true, trains });
      scape.turn();
      ctx.currentTime += 20;
    }
    expect(heard()).toBe(3);
  });
});

describe("cues", () => {
  function ready(scene: Scene = MORNING) {
    const ctx = new FakeContext();
    const scape = new Scape(asContext(ctx), blankTape);
    scape.scene(scene);
    scape.turn();
    ctx.currentTime = 100;
    ctx.played.length = 0;
    return { ctx, scape };
  }

  it("plays the same three notes for every change of mind", () => {
    const hears = (opts: object) => {
      const { ctx, scape } = ready();
      scape.cue("mind", opts);
      const which = (p: Played) => MIND.findIndex((n) => same(scape, `bar|${n.freq}`, p));
      return ctx.played.map((p) => [(p.at - 100).toFixed(3), p.speed, p.gain, which(p)]);
    };
    const phrase = hears({});
    expect(phrase).toHaveLength(3);
    expect(phrase.map((n) => Number(n[0]))).toEqual(MIND.map((n) => n.at));
    expect(phrase.map((n) => n[3])).toEqual([0, 1, 2]);
    // Near or far, whoever it was, and whatever anyone tries to say about it.
    for (const opts of [{ x: -1 }, { x: 1, near: 0.3 }, { who: "rosa" }, { option: "a" }, { option: "b", color: "#f00" }]) expect(hears(opts)).toEqual(phrase);
  });

  it("lets a chord wait for its notes, all of them, but not for long", () => {
    const heard = (late: number) => {
      const ctx = new FakeContext();
      const inbox: Array<() => void> = [];
      const slow = () => {
        const worker = blankTape();
        const answer = worker.postMessage.bind(worker) as (m: unknown) => void;
        worker.postMessage = (m: unknown) => { inbox.push(() => answer(m)); };
        return worker;
      };
      const scape = new Scape(asContext(ctx), slow);
      scape.cue("day");
      inbox.splice(0, 3).forEach((post) => post());
      scape.turn();
      expect(ctx.played).toHaveLength(0);
      inbox.splice(0).forEach((post) => post());
      ctx.currentTime = late;
      scape.turn();
      return ctx.played.filter((p) => p.seconds === 3 && p.at >= late).length;
    };
    expect(heard(0.4)).toBe(4);
    expect(heard(2)).toBe(0);
  });

  it("minds a door less each time, and hears it again after a while", () => {
    const { ctx, scape } = ready();
    const door = (at: number) => {
      ctx.currentTime = at;
      ctx.played.length = 0;
      scape.cue("door");
      return ctx.played[0].gain;
    };
    const first = door(100);
    const lunch = [102, 104, 106, 108, 110].map(door);
    expect(lunch[4]).toBeLessThan(first * 0.5);
    expect(lunch[4]).toBeGreaterThan(first * 0.25);
    expect(door(180)).toBeGreaterThan(first * 0.8);
  });

  it("hears a crowd as the three people closest by, each at their own pace", () => {
    const { ctx, scape } = ready();
    const crowd = Array.from({ length: 12 }, (_, i) => ({ who: `p${i}`, near: 0.15 + i * 0.06, every: 0.31 + ((i * 7) % 12) * 0.007, next: 100 + i * 0.027 }));
    for (let t = 100; t < 106; t += 1 / 60) {
      ctx.currentTime = t;
      for (const w of crowd) {
        if (t < w.next) continue;
        w.next += w.every;
        scape.cue("step", { near: w.near, who: w.who });
      }
    }
    // Once everyone has taken a step, only the closest three: under ten a second.
    const later = ctx.played.filter((p) => p.at > 101);
    expect(later.length).toBeGreaterThan(30);
    expect(later.length).toBeLessThan(50);
    // Every other foot is the light one, and even that is somebody close.
    const loud = later.map((p) => p.gain).sort((x, y) => x - y);
    expect(loud[0]).toBeGreaterThan(0.6 * 0.32 * 0.7);
    expect(loud[loud.length - 1] / loud[0]).toBeGreaterThan(2.5);
    // They walk past each other, not in step.
    const gaps = later.slice(1).map((p, i) => p.at - later[i].at);
    expect(Math.max(...gaps) / Math.min(...gaps)).toBeGreaterThan(3);
    ctx.played.length = 0;
    ctx.currentTime = 110;
    scape.cue("step", { near: 0.02, who: "far" });
    expect(ctx.played).toHaveLength(0);
    // Everybody else has gone in: now this one can be heard.
    scape.cue("step", { near: 0.2, who: "p1" });
    expect(ctx.played).toHaveLength(1);
  });

  it("hears the weather underfoot", () => {
    const step = (scene: Scene, on: "pavement" | "grass" | "wood") => {
      const { ctx, scape } = ready(scene);
      scape.cue("step", { on });
      return ["pavement", "grass", "wood", "snow", "leaves"].filter((g) => ctx.played.some((p) => [0, 1, 2, 3, 4].some((i) => same(scape, `foley|step-${g}|${i}`, p))));
    };
    expect(step(MORNING, "pavement")).toEqual(["pavement"]);
    expect(step({ ...MORNING, weather: "snow" }, "pavement")).toEqual(["snow"]);
    expect(step({ ...MORNING, weather: "snow" }, "wood")).toEqual(["wood"]);
    expect(step({ ...MORNING, season: "autumn" }, "grass")).toEqual(["leaves"]);
  });

  it("puts things where they are on screen", () => {
    const { ctx, scape } = ready({ ...MORNING, view: VIEW, places: CHURCH });
    scape.cue("door", { at: { x: 1100, y: 400 } });
    const pan = ctx.nodes.filter((n) => n.kind === "panner").at(-1)!.pan as FakeParam;
    expect(pan.value).toBeGreaterThan(0.5);
    ctx.currentTime += 1;
    scape.cue("door", { at: { x: 100, y: 400 } });
    expect((ctx.nodes.filter((n) => n.kind === "panner").at(-1)!.pan as FakeParam).value).toBeLessThan(-0.5);
  });

  it("follows a car while it is there and lets it go when it is not", () => {
    const loops = (n: number) => { const { ctx } = hear({ ...MORNING, view: VIEW, places: CHURCH }, 6, (s, t) => { if (t > 2 && t < 4) for (let i = 0; i < n; i++) s.track("car", `c${i}`, 300 + t * 60, 400 + i * 20); }); return ctx.played.filter((p) => p.loop && p.at > 2).length; };
    expect(loops(0)).toBe(0);
    expect(loops(1)).toBe(2);
    expect(loops(9)).toBe(4);
  });
});

describe("making room for words", () => {
  const goals = (act: (s: Scape, ctx: FakeContext) => void) => {
    const ctx = new FakeContext();
    const scape = new Scape(asContext(ctx), blankTape);
    act(scape, ctx);
    const param = (g: GainNode) => g.gain as unknown as FakeParam;
    const room = (scape.desk as unknown as { room: GainNode }).room;
    return { air: param(scape.desk.air), room: param(room) };
  };

  it("steps back three and a half decibels under a card, and well back for a voice", () => {
    const card = goals((s) => s.desk.setCard(true, 1));
    expect(card.air.goal * card.room.goal).toBeCloseTo(db(UNDER_CARD), 5);
    expect(card.room.goal).toBe(1);
    const voice = goals((s) => { s.desk.setCard(true, 1); s.desk.setVoice(true, 1); });
    expect(voice.air.goal * voice.room.goal).toBeCloseTo(db(UNDER_VOICE), 5);
    expect(UNDER_CARD).toBeLessThanOrEqual(-3);
    expect(UNDER_CARD).toBeGreaterThanOrEqual(-4);
  });

  it("waits out the gap between two lines before coming back", () => {
    const { air } = goals((s) => { s.desk.setCard(true, 1); s.desk.setCard(false, 3); s.desk.setCard(true, 3.2); });
    const [down, , up, , again] = air.events.slice(-6).filter((e) => e.kind === "target" || e.kind === "cancel").slice(1);
    expect(down).toMatchObject({ kind: "target", at: 1 });
    expect(up).toMatchObject({ kind: "target", at: 3 + DUCK.hold, value: 1 });
    // The return was called off before it began.
    expect(air.events.at(-2)).toMatchObject({ kind: "cancel", at: 3.2 });
    expect(again).toMatchObject({ kind: "target", at: 3.2 });
  });

  it("holds until every voice has finished, and forgives a second goodbye", () => {
    const host = new FakeHost();
    const sound = new Sound(host);
    host.click();
    sound.enable();
    const desk = (sound as unknown as { scape: Scape }).scape.desk as unknown as { room: GainNode };
    const room = () => (desk.room.gain as unknown as FakeParam).goal;
    const one = sound.voice();
    const two = sound.voice();
    one();
    one();
    expect(room()).toBeLessThan(0.5);
    two();
    expect(room()).toBe(1);
  });

  it("is lifted at the default volume, silent at none, and has a little more to give", () => {
    expect(20 * Math.log10(gainOf(DEFAULT_VOLUME))).toBeCloseTo(LIFT, 6);
    expect(gainOf(0)).toBe(0);
    expect(gainOf(1) / gainOf(DEFAULT_VOLUME)).toBeCloseTo(2, 0);
    expect(gainOf(7)).toBe(gainOf(1));
  });
});
