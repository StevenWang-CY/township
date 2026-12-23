/**
 * tracks: things that go on while you watch them.
 *
 * The scene says "this car is here" every frame. While it keeps saying so
 * there is a car to hear, moving with it; when it stops saying so, the sound
 * goes quiet by itself. Nobody has to remember to turn anything off.
 */
import { fnv1a, mulberry32 } from "../hash.ts";
import { clamp } from "./dsp.ts";
import type { Desk, Strip } from "./desk.ts";
import { Chat } from "./callers/people.ts";
import type { Turn } from "./callers/turn.ts";
import type { Heard, Pt } from "./place.ts";
import type { TrackKind } from "./types.ts";

/** Seconds without a word before something is taken to be gone. */
const GONE = 0.6;
/** World px a second at which a car is at full voice. */
const CRUISE = 62;
/** The nearest few are heard; the rest are part of the hum. */
const MOST: Readonly<Record<TrackKind, number>> = { car: 2, talk: 2 };

class Car {
  private readonly tyres: GainNode;
  private readonly engine: GainNode;
  private readonly air: BiquadFilterNode;
  private readonly pan: StereoPannerNode;
  private readonly wheels: AudioBufferSourceNode;
  private readonly sources: AudioBufferSourceNode[];
  private from?: Pt;
  private then = 0;
  private speed = 0;

  constructor(private readonly desk: Desk, to: Strip, road: AudioBuffer, idle: AudioBuffer, now: number) {
    const { ctx } = desk;
    this.air = ctx.createBiquadFilter();
    this.air.type = "lowpass";
    this.air.Q.value = 0.4;
    this.pan = ctx.createStereoPanner();
    this.air.connect(this.pan).connect(to.input);
    const loop = (buffer: AudioBuffer, gain: GainNode) => {
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.loop = true;
      gain.gain.value = 0;
      source.connect(gain).connect(this.air);
      source.start(now);
      return source;
    };
    this.tyres = ctx.createGain();
    this.engine = ctx.createGain();
    this.wheels = loop(road, this.tyres);
    this.sources = [this.wheels, loop(idle, this.engine)];
  }

  follow(at: Pt, { x, near }: Heard, now: number): void {
    if (this.from && now > this.then) {
      const v = Math.hypot(at.x - this.from.x, at.y - this.from.y) / (now - this.then);
      this.speed += (Math.min(v, CRUISE * 1.5) - this.speed) * 0.5;
    }
    this.from = { x: at.x, y: at.y };
    this.then = now;
    const go = this.speed / CRUISE;
    const ease = (p: AudioParam, v: number) => p.setTargetAtTime(v, now, 0.16);
    ease(this.tyres.gain, near * clamp(Math.pow(go, 1.3), 0, 1.3));
    ease(this.engine.gain, near * (0.3 + 0.35 * clamp(go)));
    ease(this.wheels.playbackRate, 0.78 + 0.24 * clamp(go, 0, 1.3));
    ease(this.pan.pan, x);
    ease(this.air.frequency, this.desk.hz(900 + 4200 * near));
  }

  leave(now: number): void {
    for (const g of [this.tyres, this.engine]) g.gain.setTargetAtTime(0, now, 0.25);
    for (const s of this.sources) s.stop(now + 1.6);
    this.sources[0].onended = () => this.pan.disconnect();
  }
}

interface Held { kind: TrackKind; x: number; y: number; fresh: boolean; quiet: number; car?: Car; chat?: Chat }

export class Tracks {
  private readonly held = new Map<string, Held>();
  private readonly street: Strip;
  private readonly corner: Strip;

  constructor(private readonly desk: Desk) {
    this.street = desk.strip("air", 0.08);
    this.corner = desk.strip("air", 0.25);
    // A car passing close is about -40 LUFS, two people talking about -42.
    this.street.to(0.32, 0, 0.01);
    this.corner.to(0.25, 0, 0.01);
  }

  /** Every frame, for as long as it lasts. */
  hold(kind: TrackKind, id: string, x: number, y: number): void {
    const key = `${kind}|${id}`;
    let h = this.held.get(key);
    if (!h) this.held.set(key, (h = { kind, x, y, fresh: true, quiet: 0 }));
    h.x = x;
    h.y = y;
    h.fresh = true;
  }

  tick(turn: Turn, passed: number): void {
    const here: Array<{ key: string; h: Held; heard: Heard }> = [];
    for (const [key, h] of this.held) {
      h.quiet = h.fresh ? 0 : h.quiet + passed;
      h.fresh = false;
      if (h.quiet > GONE) {
        h.car?.leave(turn.now);
        this.held.delete(key);
      } else here.push({ key, h, heard: turn.where(h, 0) });
    }
    here.sort((a, b) => b.heard.near - a.heard.near);
    const count: Record<TrackKind, number> = { car: 0, talk: 0 };
    for (const { key, h, heard } of here) {
      const audible = heard.near > 0.12 && count[h.kind]++ < MOST[h.kind];
      if (h.kind === "car") this.drive(h, heard, audible, turn);
      else if (audible) (h.chat ??= new Chat(mulberry32(fnv1a(key)), turn.now + 0.2)).tick(turn, this.corner, heard);
      else h.chat = undefined;
    }
  }

  private drive(h: Held, heard: Heard, audible: boolean, turn: Turn): void {
    if (!audible) {
      h.car?.leave(turn.now);
      h.car = undefined;
      return;
    }
    if (!h.car) {
      const road = turn.shelf.get("tyres");
      const idle = turn.shelf.get("engine");
      if (!road || !idle) return;
      h.car = new Car(this.desk, this.street, road, idle, turn.now);
    }
    h.car.follow(h, heard, turn.now);
  }
}
