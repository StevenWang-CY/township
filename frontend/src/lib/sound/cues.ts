/**
 * cues: things that happen once, because somebody did them.
 *
 * A cue plays now or not at all. (Only a day's chord may wait a moment for its
 * notes, the first time.) A crowd is heard as the few people closest by, and
 * no sound is allowed to rattle.
 */
import { fnv1a, mulberry32 } from "../hash.ts";
import { clamp, db, lerp, type Rng } from "./dsp.ts";
import type { Desk, Strip } from "./desk.ts";
import { CALL_LUFS } from "./make/birds.ts";
import { FOLEY, TAKES, type Foley, type Ground } from "./make/foley.ts";
import { DAYS, MIND, type Note } from "./make/notes.ts";
import type { Heard } from "./place.ts";
import type { Shelf } from "./shelf.ts";
import type { CueName, CueOptions, Scene } from "./types.ts";

/** Loudest moment of a note, LUFS. Clear of the bed, well under a voice. */
const NOTE_LUFS = { mind: -37, day: -39 } as const;

/** Seconds a day's chord will wait for its notes to be made. */
const PATIENCE = 1.5;

/** At lunch everyone uses the same door, and after the first time it is only a
 *  door: dB off for each, how many of those add up, seconds to forget them. */
const WEAR = { each: 3, most: 3, forget: 12 } as const;

/** People close enough to be heard walking, each at their own pace. Any more,
 *  and it is the street. After this many seconds without a step, they stopped. */
const WALKERS = 3;
const STOPPED = 0.9;

/** Seconds before the same thing may sound again. */
const REST: Readonly<Record<CueName, number>> = {
  step: 0.04, door: 0.55, page: 0.35, pen: 0.8, ballot: 0.5, chair: 0.3, news: 2.5, card: 1.1, mind: 1.8, day: 2.5,
};

export class Cues {
  private readonly rng: Rng = mulberry32(0x5eed);
  private readonly hands: Strip;
  private readonly notes: Strip;
  private readonly last = new Map<CueName, number>();
  private readonly takes = new Map<Foley, number>();
  /** Whoever is walking, how close, and which foot is next. */
  private readonly walkers = new Map<string, { at: number; near: number; light: boolean }>();
  private days = 0;
  /** A chord still waiting for its notes, and when to give up on it. */
  private late: { chord: readonly Note[]; until: number } | null = null;
  private worn = 0;
  private warmed = false;

  constructor(private readonly desk: Desk, private readonly shelf: Shelf) {
    this.hands = desk.strip("foley", 0.02);
    this.notes = desk.strip("notes", 0.32);
    this.hands.to(1, 0, 0.01);
    this.notes.to(1, 0, 0.01);
    // Ahead of everything else: the first page often turns on the same press
    // that asks for the sound.
    for (const n of [...MIND, ...DAYS.flat()]) this.note(n);
  }

  /** Every turn. */
  tick(now: number): void {
    if (this.late) this.turnPage(this.late, now);
    if (this.warmed) return;
    this.warmed = true;
    // One of everything early: a sound that has to be made first comes late.
    for (const name of FOLEY) this.shelf.get(`foley|${name}|0`);
  }

  play(name: CueName, opts: CueOptions, { x, near }: Heard, scene: Readonly<Scene>, now: number): void {
    if (near < 0.05) return;
    if (name === "step" && !this.stands(opts.who ?? "", near, now)) return;
    const since = now - (this.last.get(name) ?? -Infinity);
    if (since < REST[name]) return;
    this.last.set(name, now);
    switch (name) {
      case "step": return this.step(opts, { x, near }, scene, now);
      case "mind": this.phrase(MIND, x * 0.4, NOTE_LUFS.mind, now); return;
      case "day": return this.turnPage({ chord: DAYS[this.days++ % DAYS.length], until: now + PATIENCE }, now);
      case "door": return this.hand("door", { x, near }, now, 1, this.wear(since));
      default: return this.hand(name, { x, near }, now);
    }
  }

  /** Is this one of the few people whose steps stand out? */
  private stands(who: string, near: number, now: number): boolean {
    const me = this.walkers.get(who) ?? { at: now, near, light: true };
    this.walkers.set(who, Object.assign(me, { at: now, near, light: !me.light }));
    let closer = 0;
    for (const [id, w] of this.walkers) {
      if (now - w.at > STOPPED) this.walkers.delete(id);
      else if (w.near > near) closer += 1;
    }
    return closer < WALKERS;
  }

  /** Feet land three times a second here, which would sound like running, so
   *  each person has a heavy foot and a light one, as people do. */
  private step({ on = "pavement", who = "" }: CueOptions, from: Heard, scene: Readonly<Scene>, now: number): void {
    const ground: Ground = on === "wood" ? "wood"
      : scene.weather === "snow" ? "snow"
      : on === "grass" && scene.season === "autumn" ? "leaves"
      : on;
    const shoes = (fnv1a(who) % 100) / 100;
    const light = who !== "" && this.walkers.get(who)?.light;
    const gain = lerp(0.82, 1, (shoes * 7) % 1) * (light ? 0.32 : 1);
    this.hand(`step-${ground}`, from, now, lerp(0.92, 1.1, shoes), gain);
    if (scene.weather === "rain" && ground !== "wood") this.hand("splash", from, now, 1, gain);
  }

  private wear(since: number): number {
    this.worn *= Math.exp(-since / WEAR.forget);
    const gain = db(-WEAR.each * this.worn);
    this.worn = Math.min(WEAR.most, this.worn + 1);
    return gain;
  }

  /** A different take each time; while that one is being made, any other. */
  private take(name: Foley, turn: number): AudioBuffer | null {
    let sound: AudioBuffer | null = null;
    for (let k = 0; k < TAKES && !sound; k++) sound = this.shelf.get(`foley|${name}|${(turn + k) % TAKES}`);
    return sound;
  }

  private hand(name: Foley, { x, near }: Heard, at: number, speed = 1, gain = 1): void {
    const turn = this.takes.get(name) ?? 0;
    this.takes.set(name, turn + 1);
    const sound = this.take(name, turn);
    if (!sound) return;
    const loose = 0.97 + this.rng() * 0.06;
    this.desk.play(sound, this.hands, { at, x, near, speed: speed * loose, gain: gain * (0.86 + this.rng() * 0.14) });
  }

  /** A day turns: paper, and a chord with it. */
  private turnPage(day: { chord: readonly Note[]; until: number }, now: number): void {
    const rung = now <= day.until && this.phrase(day.chord, 0, NOTE_LUFS.day, now + 0.14);
    if (rung) this.hand("page", { x: 0, near: 1 }, now);
    this.late = rung || now > day.until ? null : day;
  }

  private note({ freq }: Note): AudioBuffer | null {
    return this.shelf.get(`bar|${freq}`);
  }

  /** The same notes at the same weight, every time and for everyone. All of
   *  them or none: false while any is still being made. */
  private phrase(notes: readonly Note[], x: number, lufs: number, now: number): boolean {
    const sounds = notes.map((n) => this.note(n));
    if (sounds.includes(null)) return false;
    const level = db(lufs - CALL_LUFS);
    notes.forEach((n, i) => this.desk.play(sounds[i]!, this.notes, { at: now + n.at, gain: n.gain * level, x: clamp(x, -1, 1) }));
    return true;
  }
}
