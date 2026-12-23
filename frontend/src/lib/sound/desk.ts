/**
 * desk: the one audio graph in the app.
 *
 *   air ───┬─────────────────┬─ weather ─┐
 *          └─ trees and open │           │
 *             air, echoing ──┘           ├─ room ─ volume ─ fade ─ ceiling
 *   foley, notes ────────────────────────┘
 *
 * The air steps back a little while someone's words are on screen; the whole
 * room steps back further for a real voice. A real voice is not routed
 * through here: an element handed to the graph falls silent whenever the
 * graph sleeps, and people may want voices without the town.
 */
import { clamp, db } from "./dsp.ts";

/** What the town gives up for words, dB: under a speech card, and a voice. */
export const UNDER_CARD = -3.5;
export const UNDER_VOICE = -14;
/** Seconds to get out of the way, to wait in case someone answers, to return. */
export const DUCK = { attack: 0.12, hold: 0.4, release: 0.9 } as const;

/** One-shots booked or sounding at once. A town never comes near it. */
const MOST = 96;

/** The mix is written for a quiet room, with the town near -41 LUFS. From a
 *  phone in a kitchen that is silence, so all of it plays this much louder, dB:
 *  near -32, still a good ten under somebody speaking. */
export const LIFT = 9;
export const DEFAULT_VOLUME = 0.7;
/** Slider to gain: the lift at the default, and twice that all the way up. */
export const gainOf = (volume: number): number => db(LIFT) * Math.pow(clamp(volume) / DEFAULT_VOLUME, 2);

export interface Shot {
  /** Context time. Never in the past. */
  at: number;
  gain?: number;
  x?: number;
  near?: number;
  /** Playback speed, which is also pitch. */
  speed?: number;
  /** Let go after this many seconds instead of playing to the end. */
  length?: number;
}

/** One layer's channel. */
export class Strip {
  private level = 0;
  constructor(readonly input: GainNode) { input.gain.value = 0; }

  /** Move to a level over about `seconds`. Changes too small to hear wait. */
  to(level: number, now: number, seconds: number): void {
    if (level === this.level || Math.abs(level - this.level) < this.level * 0.03) return;
    this.level = level;
    this.input.gain.setTargetAtTime(level, now, seconds / 3);
  }
}

/** Straight up to half of full scale, then it bends. Nothing we play gets
 *  there; if everything ever happened at once, it would not crackle. */
function ceiling(): Float32Array<ArrayBuffer> {
  const curve = new Float32Array(2049);
  for (let i = 0; i < curve.length; i++) {
    const v = (i / (curve.length - 1)) * 2 - 1;
    const a = Math.abs(v);
    curve[i] = a <= 0.5 ? v : Math.sign(v) * (0.5 + 0.47 * Math.tanh((a - 0.5) / 0.47));
  }
  return curve;
}

export class Desk {
  /** What is always there, whoever calls from it, and what goes by. */
  readonly air: GainNode;
  /** Feet, doors, paper. */
  readonly foley: GainNode;
  readonly notes: GainNode;
  private readonly echo: ConvolverNode;
  private readonly airEcho: GainNode;
  private readonly weather: BiquadFilterNode;
  private readonly room: GainNode;
  private readonly volume: GainNode;
  private readonly fade: GainNode;
  private open = 0;
  private card = false;
  private voice = false;
  /** One-shots sounding or booked. */
  private busy = 0;

  constructor(readonly ctx: BaseAudioContext) {
    const gain = () => ctx.createGain();
    this.air = gain();
    this.foley = gain();
    this.notes = gain();
    this.airEcho = gain();
    this.room = gain();
    this.volume = gain();
    this.fade = gain();
    this.fade.gain.value = 0;
    this.weather = ctx.createBiquadFilter();
    this.weather.type = "lowpass";
    this.weather.Q.value = 0.5;
    const top = ctx.createWaveShaper();
    top.curve = ceiling();

    this.echo = ctx.createConvolver();
    this.echo.normalize = false;

    this.air.connect(this.weather);
    this.airEcho.connect(this.echo);
    this.echo.connect(this.weather);
    this.weather.connect(this.room);
    this.foley.connect(this.room);
    this.notes.connect(this.room);
    this.room.connect(this.volume).connect(this.fade).connect(top).connect(ctx.destination);
  }

  /** There is no echo until it has been made. */
  get hasEcho(): boolean { return this.echo.buffer !== null; }
  setEcho(left: AudioBuffer, right: AudioBuffer): void {
    const both = this.ctx.createBuffer(2, left.length, left.sampleRate);
    both.getChannelData(0).set(left.getChannelData(0));
    both.getChannelData(1).set(right.getChannelData(0));
    this.echo.buffer = both;
  }

  /** A channel into a bus, with some of it sent out to echo. */
  strip(bus: "air" | "foley" | "notes", echo: number): Strip {
    const input = this.ctx.createGain();
    input.connect(this[bus]);
    const send = this.ctx.createGain();
    send.gain.value = echo;
    input.connect(send).connect(bus === "air" ? this.airEcho : this.echo);
    return new Strip(input);
  }

  /** Play something once, from where it is. */
  play(buffer: AudioBuffer, to: Strip, { at, gain = 1, x = 0, near = 1, speed = 1, length }: Shot): void {
    if (this.busy >= MOST) return;
    const { ctx } = this;
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = speed;
    const level = ctx.createGain();
    level.gain.value = gain * near;
    let last: AudioNode = source.connect(level);
    if (near < 0.95) {
      // Distance takes the top first.
      const air = ctx.createBiquadFilter();
      air.type = "lowpass";
      air.Q.value = 0.4;
      air.frequency.value = this.hz(2400 * Math.pow(6.5, near));
      last = last.connect(air);
    }
    if (Math.abs(x) > 0.01) {
      const pan = ctx.createStereoPanner();
      pan.pan.value = clamp(x, -1, 1);
      last = last.connect(pan);
    }
    last.connect(to.input);
    this.busy += 1;
    source.onended = () => { this.busy -= 1; last.disconnect(); };
    source.start(at);
    if (length !== undefined) {
      level.gain.setValueAtTime(gain * near, at + length);
      level.gain.linearRampToValueAtTime(0, at + length + 0.18);
      source.stop(at + length + 0.2);
    }
  }

  /** A headset on a phone line has no room above 8 kHz. */
  hz(wanted: number): number { return Math.min(wanted, this.ctx.sampleRate * 0.48); }

  /** What the weather lets through, Hz. */
  setOpen(wanted: number, now: number): void {
    const hz = this.hz(wanted);
    if (hz === this.open) return;
    if (this.open === 0) this.weather.frequency.value = hz;
    this.open = hz;
    this.weather.frequency.setTargetAtTime(hz, now, 1.6);
  }

  setVolume(volume: number, now: number): void { this.volume.gain.setTargetAtTime(gainOf(volume), now, 0.03); }

  /** Bring the town up slowly, or let it go. */
  setFade(on: boolean, now: number, seconds: number): void {
    this.fade.gain.cancelScheduledValues(now);
    this.fade.gain.setTargetAtTime(on ? 1 : 0, now, seconds / 3);
  }

  setCard(on: boolean, now: number): void {
    if (on === this.card) return;
    this.card = on;
    this.duck(now, on);
  }

  setVoice(on: boolean, now: number): void {
    if (on === this.voice) return;
    this.voice = on;
    this.duck(now, on);
  }

  private duck(now: number, down: boolean): void {
    const air = db(this.voice ? UNDER_VOICE : this.card ? UNDER_CARD : 0);
    const room = db(this.voice ? UNDER_VOICE + 4 : 0);
    // The air sits inside the room, so it only takes what the room has not.
    for (const [param, level] of [[this.air.gain, air / room], [this.airEcho.gain, air / room], [this.room.gain, room]] as const) {
      param.cancelScheduledValues(now);
      if (down) param.setTargetAtTime(level, now, DUCK.attack / 2.3);
      else param.setTargetAtTime(level, now + DUCK.hold, DUCK.release / 2.3);
    }
  }
}
