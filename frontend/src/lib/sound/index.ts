/**
 * sound: what the rest of the app calls.
 *
 * The town is silent until somebody asks to hear it, and the choice is
 * remembered. There is one audio context. It is created inside a click, a tap
 * or a key press and nowhere else, sleeps while the tab is hidden, and while
 * it is not running nothing is kept for later: a cue that cannot be heard now
 * is a cue that did not happen. (Only a day may wait, for the second or so the
 * sound needs to come on: the press that asks for it often turns the page.)
 *
 *   sound.scene({ hour, season, weather, ... })   every frame, very cheap
 *   sound.track("car", id, x, y)                  every frame while it lasts
 *   sound.cue("door", { at })                     once, when it happens
 *   sound.speaking(true)                          words are on screen
 *   const done = sound.voice()                    a real voice; call when over
 *   sound.enable(), disable(), volume(0..1)       the visitor's own choice
 */
import { clamp } from "./dsp.ts";
import { DEFAULT_VOLUME } from "./desk.ts";
import { browser, type Host } from "./host.ts";
import { Scape } from "./scape.ts";
import type { CueName, CueOptions, Scene, TrackKind } from "./types.ts";

export { placesFor, type Places } from "./place.ts";
export type { CueName, CueOptions, Scene, TrackKind } from "./types.ts";

export interface SoundState {
  /** The visitor wants to hear the town. */
  readonly on: boolean;
  /** 0 to 1. */
  readonly volume: number;
  /** Wanted since an earlier visit; the browser needs one click or key first. */
  readonly waiting: boolean;
}

/** Seconds for the town to come up when asked for, and to go. */
const RISE = 2.5;
const FALL = 0.5;
/** The same for a tab that was hidden and is back. */
const WAKE = 0.8;
const HIDE = 0.1;
/** How long a day waits for the sound to come on. */
const PATIENCE = 1.5;

export class Sound {
  private state: SoundState;
  private ctx: AudioContext | null = null;
  private scape: Scape | null = null;
  /** Running, wanted and in view: the only time anything is played. */
  private live = false;
  /** On its way to being live, and whether a day turned meanwhile. */
  private coming = false;
  private turned = false;
  private card = false;
  private voices = 0;
  private rise = RISE;
  private stopTurns?: () => void;
  private stopSleep?: () => void;
  private readonly listeners = new Set<() => void>();

  constructor(private readonly host: Host = browser) {
    const { on, volume } = this.recall();
    this.state = { on, volume, waiting: on };
    host.onGesture(() => { if (this.state.on && !this.live) this.start(); });
    host.onVisibility(() => { if (host.hidden()) this.sleep(HIDE); else if (this.state.on) { this.rise = WAKE; this.start(); } });
  }

  /* ── The visitor's choice ─────────────────────────────────── */

  /** Call from a click. Without one, it starts at the next click anywhere. */
  enable = (): void => {
    this.rise = RISE;
    // Nobody asks to hear a town at no volume.
    if (this.state.volume === 0) this.volume(DEFAULT_VOLUME);
    this.set({ on: true });
    this.start();
  };

  disable = (): void => {
    this.set({ on: false, waiting: false });
    this.sleep(FALL);
  };

  toggle = (): void => {
    const { on, waiting, volume } = this.state;
    if (on && !waiting && volume > 0) this.disable();
    else this.enable();
  };

  volume = (v: number): void => {
    if (!Number.isFinite(v)) return;
    this.set({ volume: clamp(v) });
    if (this.scape && this.ctx) this.scape.desk.setVolume(this.state.volume, this.ctx.currentTime);
  };

  /* ── What the town tells us ───────────────────────────────── */

  scene(scene: Readonly<Scene>): void { if (this.live) this.scape!.scene(scene); }
  cue(name: CueName, opts?: CueOptions): void {
    if (this.live) this.scape!.cue(name, opts);
    else if (name === "day") this.turned = this.coming;
  }
  track(kind: TrackKind, id: string, x: number, y: number): void { if (this.live) this.scape!.track(kind, id, x, y); }

  /** Somebody's words are on screen: the town steps back a little. */
  speaking(on: boolean): void {
    if (on === this.card) return;
    this.card = on;
    if (this.live) this.scape!.desk.setCard(on, this.ctx!.currentTime);
  }

  /** A real voice is playing: everything steps well back until the returned
   *  function is called. Works whatever plays the voice. */
  voice(): () => void {
    let over = false;
    this.count(1);
    return () => { if (!over) { over = true; this.count(-1); } };
  }

  private count(by: number): void {
    this.voices += by;
    if (this.live) this.scape!.desk.setVoice(this.voices > 0, this.ctx!.currentTime);
  }

  /* ── For the interface ────────────────────────────────────── */

  subscribe = (fn: () => void): (() => void) => {
    this.listeners.add(fn);
    return () => { this.listeners.delete(fn); };
  };
  snapshot = (): SoundState => this.state;

  /** Let go of everything (a page being replaced under us). */
  close(): void {
    this.live = false;
    this.stopTurns?.();
    this.stopSleep?.();
    this.scape?.shelf.close();
    void this.ctx?.close().catch(() => {});
    this.scape = null;
    this.ctx = null;
  }

  /* ── Waking and sleeping ──────────────────────────────────── */

  private start(): void {
    if (!this.state.on || this.host.hidden()) return;
    this.stopSleep?.();
    if (!this.live) {
      this.coming = true;
      this.host.after(PATIENCE, () => { this.coming = this.turned = false; });
    }
    if (!this.ctx) {
      if (!this.host.touched()) return this.set({ waiting: true });
      this.ctx = this.host.context();
      if (!this.ctx) return this.set({ on: false, waiting: false });
      this.scape = new Scape(this.ctx, this.host.worker);
      this.ctx.onstatechange = () => this.follow();
    }
    this.set({ waiting: false });
    // Phones also stop a context for a call or a locked screen; asking again
    // is harmless and, inside a gesture, works.
    if (this.ctx.state !== "running") void this.ctx.resume().catch(() => {});
    this.follow();
  }

  private follow(): void {
    const { ctx, scape } = this;
    if (!ctx || !scape) return;
    const live = this.state.on && ctx.state === "running" && !this.host.hidden();
    if (live === this.live) {
      if (live) scape.desk.setFade(true, ctx.currentTime, this.rise);
      return;
    }
    this.live = live;
    this.stopTurns?.();
    if (!live) return;
    const now = ctx.currentTime;
    scape.desk.setVolume(this.state.volume, now);
    scape.desk.setCard(this.card, now);
    scape.desk.setVoice(this.voices > 0, now);
    scape.desk.setFade(true, now, this.rise);
    const turn = () => { this.stopTurns = this.host.after(scape.turn(), turn); };
    turn();
    if (this.turned) scape.cue("day");
    this.coming = this.turned = false;
  }

  /** Go quiet, then stop the context, so a silent town costs nothing. */
  private sleep(seconds: number): void {
    const { ctx, scape } = this;
    this.stopSleep?.();
    this.stopTurns?.();
    this.live = false;
    if (!ctx || !scape) return;
    scape.desk.setFade(false, ctx.currentTime, seconds);
    this.stopSleep = this.host.after(seconds * 1.3, () => { void ctx.suspend().catch(() => {}); });
  }

  /* ── Remembering ──────────────────────────────────────────── */

  private recall(): { on: boolean; volume: number } {
    try {
      const saved = JSON.parse(this.host.load() ?? "null") as { on?: unknown; volume?: unknown } | null;
      return {
        on: saved?.on === true,
        volume: typeof saved?.volume === "number" && Number.isFinite(saved.volume) ? clamp(saved.volume) : DEFAULT_VOLUME,
      };
    } catch {
      return { on: false, volume: DEFAULT_VOLUME };
    }
  }

  private set(patch: Partial<SoundState>): void {
    const next = { ...this.state, ...patch };
    const was = this.state;
    if (next.on === was.on && next.volume === was.volume && next.waiting === was.waiting) return;
    this.state = next;
    if (next.on !== was.on || next.volume !== was.volume) this.host.save(JSON.stringify({ on: next.on, volume: next.volume }));
    for (const fn of this.listeners) fn();
  }
}

export const sound = new Sound();

// A hot reload brings a second module; the first must not go on playing.
import.meta.hot?.dispose(() => sound.close());
