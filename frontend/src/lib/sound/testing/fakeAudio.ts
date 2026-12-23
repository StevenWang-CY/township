/**
 * An audio context that plays nothing and writes everything down, with a
 * clock the test moves by hand; and a page to go with it.
 */
import type { Host } from "../host.ts";

export interface ParamEvent { kind: "set" | "line" | "target" | "cancel"; value: number; at: number; tau?: number }

export class FakeParam {
  readonly events: ParamEvent[] = [];
  constructor(public value: number) {}
  setValueAtTime(value: number, at: number) { this.events.push({ kind: "set", value, at }); return this; }
  linearRampToValueAtTime(value: number, at: number) { this.events.push({ kind: "line", value, at }); return this; }
  setTargetAtTime(value: number, at: number, tau: number) { this.events.push({ kind: "target", value, at, tau }); return this; }
  setValueCurveAtTime(curve: ArrayLike<number>, at: number) { this.events.push({ kind: "line", value: curve[curve.length - 1], at }); return this; }
  cancelScheduledValues(at: number) { this.events.push({ kind: "cancel", value: 0, at }); return this; }
  /** Where the last instruction is taking it. */
  get goal(): number { return [...this.events].reverse().find((e) => e.kind !== "cancel")?.value ?? this.value; }
}

export interface FakeNode {
  kind: string;
  to: FakeNode[];
  connect(next: FakeNode): FakeNode;
  disconnect(): void;
  [key: string]: unknown;
}

/** One sound that was booked: what, when, and when that was decided. */
export interface Played { at: number; bookedAt: number; seconds: number; samples: Float32Array; speed: number; loop: boolean; gain: number }

export class FakeContext {
  state: AudioContextState = "running";
  private clock = 0;
  /** Sounds under way, and when each will be over. */
  private readonly sounding = new Set<{ until: number; node: FakeNode }>();
  readonly sampleRate = 48000;
  onstatechange: (() => void) | null = null;
  readonly nodes: FakeNode[] = [];
  readonly played: Played[] = [];
  readonly destination = this.node("destination", {});

  get currentTime(): number { return this.clock; }
  set currentTime(to: number) {
    this.clock = to;
    for (const s of this.sounding) {
      if (s.until > to) continue;
      this.sounding.delete(s);
      (s.node.onended as (() => void) | undefined)?.();
    }
  }

  private node(kind: string, params: Record<string, number>): FakeNode {
    const node: FakeNode = {
      kind, to: [],
      connect(next) { this.to.push(next); return next; },
      disconnect() { this.to = []; },
    };
    for (const [name, value] of Object.entries(params)) node[name] = new FakeParam(value);
    this.nodes.push(node);
    return node;
  }

  createGain() { return this.node("gain", { gain: 1 }); }
  createBiquadFilter() { return this.node("filter", { frequency: 350, Q: 1 }); }
  createStereoPanner() { return this.node("panner", { pan: 0 }); }
  createWaveShaper() { return this.node("shaper", {}); }
  createConvolver() { return Object.assign(this.node("convolver", {}), { buffer: null }); }

  createBuffer(channels: number, length: number, sampleRate: number) {
    const data = Array.from({ length: channels }, () => new Float32Array(length));
    return { length, sampleRate, duration: length / sampleRate, numberOfChannels: channels, getChannelData: (c: number) => data[c] };
  }

  createBufferSource() {
    const node = this.node("source", { playbackRate: 1 });
    const entry = { until: Infinity, node };
    node.start = (at: number, _offset = 0, length = Infinity) => {
      const buffer = node.buffer as { duration: number; getChannelData(c: number): Float32Array };
      const next = node.to[0];
      if (!node.loop) entry.until = Math.min(entry.until, at + Math.min(length, buffer.duration) / (node.playbackRate as FakeParam).value);
      this.sounding.add(entry);
      this.played.push({
        at, bookedAt: this.currentTime, seconds: Math.min(length, buffer.duration), samples: buffer.getChannelData(0),
        speed: (node.playbackRate as FakeParam).value, loop: node.loop === true, gain: (next?.gain as FakeParam | undefined)?.value ?? 1,
      });
    };
    node.stop = (at = this.clock) => {
      // Browsers throw here, and so do we.
      if (!this.sounding.has(entry)) throw new Error("stop() before start()");
      entry.until = at;
    };
    return node;
  }

  /** Some take a moment to start, like a real one: this one until told. */
  asleep = false;
  sleep() { this.asleep = true; this.state = "suspended"; }
  wake() { this.asleep = false; this.turnTo("running"); }

  private turnTo(state: AudioContextState) {
    if (state === this.state) return;
    this.state = state;
    this.onstatechange?.();
  }
  async resume() { if (!this.asleep) this.turnTo("running"); }
  async suspend() { this.turnTo("suspended"); }
  async close() { this.turnTo("closed"); }
}

export const asContext = (fake: FakeContext): AudioContext => fake as unknown as AudioContext;

/** How long each kind of sound is, near enough. */
const SECONDS: Record<string, number> = {
  outdoors: 1, breeze: 8, gust: 7, hum: 8, leaves: 8, rain: 9, water: 9, drip: 0.16, robin: 0.42, cheep: 0.08, caw: 0.35, peep: 0.15, chirp: 0.1,
  murmur: 1.6, bell: 9, horn: 3.6, rolling: 11, tyres: 4.6, engine: 2, foley: 0.5, bar: 3,
};

/** A worker that answers at once with blank tape of the right length. */
export const blankTape = (): Worker => {
  const worker = {
    onmessage: null as ((e: { data: unknown }) => void) | null,
    onerror: null,
    postMessage({ name }: { name: string }) {
      const rate = 8000;
      this.onmessage?.({ data: { name, rate, samples: new Float32Array(Math.round(SECONDS[name.split("|")[0]] * rate)) } });
    },
    terminate() {},
  };
  return worker as unknown as Worker;
};

/** A browser tab: a clock, a memory, and a visitor who has not clicked yet. */
export class FakeHost implements Host {
  readonly contexts: FakeContext[] = [];
  memory: string | null = null;
  isHidden = false;
  isTouched = false;
  sleepy = false;
  private readonly gestures: Array<() => void> = [];
  private readonly sights: Array<() => void> = [];
  private readonly timers = new Set<{ at: number; fn: () => void }>();
  private time = 0;

  worker = blankTape;
  context() {
    const c = new FakeContext();
    if (this.sleepy) c.sleep();
    this.contexts.push(c);
    return asContext(c);
  }
  load() { return this.memory; }
  save(text: string) { this.memory = text; }
  hidden() { return this.isHidden; }
  touched() { return this.isTouched; }
  onGesture(fn: () => void) { this.gestures.push(fn); }
  onVisibility(fn: () => void) { this.sights.push(fn); }
  after(seconds: number, fn: () => void) {
    const timer = { at: this.time + seconds, fn };
    this.timers.add(timer);
    return () => { this.timers.delete(timer); };
  }

  /** The visitor clicks somewhere. */
  click(): void { this.isTouched = true; for (const fn of this.gestures) fn(); }
  show(on: boolean): void { this.isHidden = !on; for (const fn of this.sights) fn(); }

  /** Let time pass, in small steps, calling `each` before every one. */
  pass(seconds: number, each?: () => void): void {
    const end = this.time + seconds;
    while (this.time < end - 1e-9) {
      each?.();
      this.time = Math.min(end, this.time + 0.05);
      for (const c of this.contexts) if (c.state === "running") c.currentTime += 0.05;
      for (const t of [...this.timers]) if (t.at <= this.time + 1e-9) { this.timers.delete(t); t.fn(); }
    }
  }
}
