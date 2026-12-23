/**
 * CameraRig — who holds the camera, and how it moves.
 *
 * Four hands can hold it. The story frames whoever matters now; the player's
 * own body is followed when they are in town; the visitor takes it the moment
 * they drag, scroll or pinch, and gives it back with one button (or by
 * leaving it alone); and `still` is for stills. Whoever holds it, the view
 * rests on whole device pixels, keeps its subject inside the part of the
 * screen the interface leaves clear, and stays on the land.
 */
import Phaser from "phaser";
import { RENDER_DPR } from "../config";
import { WORLD_H, WORLD_W } from "../NavGrid";
import { reducedMotion } from "../../lib/motion";
import {
  Spring, clampView, clearArea, coverZoom, crispZoom, easeInOut, glide, headroom, wideZoom, type Insets, type Pt, type View,
} from "./cameraMath";

export type CameraMode = "story" | "player" | "free" | "still";

const WORLD = { width: WORLD_W, height: WORLD_H };
/** How far past the edge of the map a close view may look, world px. */
const SLACK = 56;
/** Leave the camera alone this long and the story takes it back. */
export const RETURN_AFTER_MS = 20_000;
/** Behind a title page the view wanders this far, world px, this slowly. */
const DRIFT = 44;
const DRIFT_MS = 7000;
/** The visitor's zoom range in CSS pixels per texel. */
const USER_MAX = 6;
const DRAG_PX = 6;

export interface Subject { x: number; y: number; vx?: number; vy?: number }
export interface MoveOptions {
  /** Land at once: a cut, a seek, reduced motion. */
  cut?: boolean;
  /** Milliseconds for the move; by default the path decides. */
  ms?: number;
}

export class CameraRig {
  mode: CameraMode = "story";
  /** Paper closes over the picture during a cut, 0..1. */
  veil = 0;
  private readonly cam: Phaser.Cameras.Scene2D.Camera;
  private readonly sx: Spring;
  private readonly sy: Spring;
  private readonly sz: Spring;
  private insets: Insets = { top: 0, right: 0, bottom: 0, left: 0 };
  /** Where the story last asked to look. */
  private shot: View;
  private wide = true;
  /** What a wide view is centred on, where it cannot hold the whole town. */
  private heart: Pt = { x: WORLD_W / 2, y: WORLD_H / 2 };
  /** Canvas pixels per CSS pixel when all this was measured. */
  private ratio = RENDER_DPR;
  private cover = false;
  private halfLife = 0.3;
  private path?: { at(t: number): View; to: View; t: number; ms: number };
  private cutting?: { to?: View; t: number; covered?: () => void };
  private subject?: () => Subject | null;
  private playerZoom: number | null = null;
  private userAt = -Infinity;
  private fling = { x: 0, y: 0 };
  private drag?: { id: number; x: number; y: number; moved: boolean; at: number };
  private pinch?: { dist: number; zoom: number };
  private now = 0;
  private readonly off: Array<() => void> = [];

  constructor(private readonly scene: Phaser.Scene) {
    this.cam = scene.cameras.main;
    // Positions snap to device pixels here; Phaser would snap to whole world
    // pixels, which at 4x is a four-pixel stutter.
    this.cam.setRoundPixels(false);
    this.cam.removeBounds();
    const start = this.wideView();
    this.shot = start;
    this.sx = new Spring(start.x);
    this.sy = new Spring(start.y);
    this.sz = new Spring(Math.log(start.zoom));
    this.apply();
    this.listen();
  }

  /* ── What is visible ──────────────────────────────────────── */

  private canvas() { return { width: this.scene.scale.width, height: this.scene.scale.height }; }
  private clear() { return clearArea(this.canvas(), this.insets); }

  /** Parts of the canvas the interface covers, in CSS px. */
  setInsets(css: Partial<Insets>): void {
    const next = { ...this.insets };
    for (const side of ["top", "right", "bottom", "left"] as const) {
      const v = css[side];
      if (v !== undefined) next[side] = Math.max(0, v) * RENDER_DPR;
    }
    if ((Object.keys(next) as Array<keyof Insets>).every((k) => Math.abs(next[k] - this.insets[k]) < 0.5)) return;
    this.insets = next;
    this.refit();
  }

  /** The canvas changed size, or the interface did. */
  refit(): void {
    const k = RENDER_DPR / this.ratio;
    if (k !== 1) {
      this.ratio = RENDER_DPR;
      for (const side of ["top", "right", "bottom", "left"] as const) this.insets[side] *= k;
      this.shot = { ...this.shot, zoom: crispZoom(this.shot.zoom * k, RENDER_DPR) };
      this.sz.reset(this.sz.value + Math.log(k));
      if (this.playerZoom !== null) this.playerZoom = crispZoom(this.playerZoom * k, RENDER_DPR);
      this.path = undefined;
    }
    if (this.wide && this.mode !== "player") this.shot = this.wideView();
    if (this.mode === "still") return this.land(this.shot);
    if (this.mode === "story") this.settle(this.shot, { cut: !this.scene.scene.isActive() || reducedMotion() });
    else this.apply();
  }

  wideView(): View {
    const clear = this.clear();
    const zoom = (this.cover ? coverZoom : wideZoom)(WORLD, clear, RENDER_DPR);
    return clampView({ ...this.heart, zoom }, WORLD, clear, SLACK);
  }

  /** What a wide view has room for, in world px. */
  span(): { width: number; height: number } {
    const { width, height } = this.clear();
    const { zoom } = this.wideView();
    return { width: width / zoom, height: height / zoom };
  }
  /** All of the town at once, as on any screen wider than a phone. */
  get holdsTown(): boolean {
    const { width, height } = this.span();
    return width >= WORLD_W * 0.9 && height >= WORLD_H * 0.9;
  }

  get view(): View { return { x: this.sx.value, y: this.sy.value, zoom: Math.exp(this.sz.value) }; }
  get isWide(): boolean { return this.wide; }
  get moving(): boolean { return Boolean(this.path || this.cutting); }

  /** How far over their faces to aim, so that what they say fits in above. */
  headroom(zoom: number): number { return headroom(this.clear().height / RENDER_DPR, zoom); }

  /** CSS pixels per texel for a shot size that suits this screen. */
  size(shot: "place" | "group" | "two" | "close"): number {
    const phone = this.canvas().width / RENDER_DPR < 620;
    const clear = this.clear();
    const [desk, hand] = { place: [2, 1.5], group: [3, 2], two: [4, 3], close: [5, 3.5] }[shot];
    // A short window cannot hold a tall two-shot and its words.
    const fit = clear.height / RENDER_DPR / { place: 220, group: 150, two: 118, close: 96 }[shot];
    return Math.max(1, Math.min(phone ? hand : desk, fit));
  }

  /** The world rectangle the visitor can actually see. */
  seen(pad = 0): Phaser.Geom.Rectangle {
    const { x, y, zoom } = this.view;
    const c = this.clear();
    return new Phaser.Geom.Rectangle(
      x - c.width / 2 / zoom - pad, y - c.height / 2 / zoom - pad,
      c.width / zoom + pad * 2, c.height / zoom + pad * 2,
    );
  }

  /* ── The story's hand ─────────────────────────────────────── */

  /** Frame a point. `zoom` is in CSS pixels per texel. */
  frame(at: Pt, zoom: number, opts: MoveOptions = {}): void {
    this.wide = false;
    this.settle({ x: at.x, y: at.y, zoom: crispZoom(zoom * RENDER_DPR, RENDER_DPR) }, opts);
  }

  /** The whole town; on a phone, as much of it as there is room for `near`
   *  somewhere. */
  frameTown(opts: MoveOptions & { near?: Pt } = {}): void {
    this.wide = true;
    if (opts.near) this.heart = { x: opts.near.x, y: opts.near.y };
    this.settle(this.wideView(), opts);
  }

  /** A title page is up, or has just been turned. */
  setCover(on: boolean): void {
    if (this.cover === on) return;
    this.cover = on;
    if (this.wide && this.mode === "story") this.frameTown(on ? { cut: true } : { ms: 1600 });
  }

  /** Drift with something without a new move: a slow push, a walking pair. */
  ease(at: Pt, zoom?: number, half = 0.7): void {
    if (this.mode !== "story" || this.path || this.cutting) return;
    this.halfLife = half;
    this.shot = clampView({
      ...at, zoom: zoom === undefined ? this.shot.zoom : zoom * RENDER_DPR,
    }, WORLD, this.clear(), SLACK);
  }

  private settle(to: View, opts: MoveOptions): void {
    const goal = clampView(to, WORLD, this.clear(), SLACK);
    this.shot = goal;
    if (this.mode !== "story") return;
    this.halfLife = 0.3;
    const here = this.view;
    if (opts.cut || reducedMotion() || opts.ms === 0) return this.land(goal);
    const clear = this.clear();
    const path = glide(here, goal, clear.width);
    if (path.length < 0.02) return;
    // Within a view's reach the camera travels. Further than that it would
    // only be a blur, so the page closes and opens somewhere else.
    const reach = Math.hypot(goal.x - here.x, goal.y - here.y) / (clear.width / Math.min(here.zoom, goal.zoom));
    if (reach > 1.35 && Math.min(here.zoom, goal.zoom) > 2 * RENDER_DPR) {
      this.path = undefined;
      this.cutting = { to: goal, t: 0 };
      return;
    }
    this.cutting = undefined;
    this.path = { at: path.at, to: goal, t: 0, ms: opts.ms ?? Phaser.Math.Clamp(path.length * 1000, 900, 2600) };
  }

  /** The page closes, something changes behind it, and it opens on whoever
   *  the camera is with. */
  turnPage(covered: () => void): void {
    if (reducedMotion()) {
      covered();
      const to = this.besideSubject();
      if (to) this.land(to);
      return;
    }
    this.path = undefined;
    this.cutting = { t: 0, covered };
  }

  private besideSubject(): View | null {
    const s = this.subject?.();
    return s ? clampView({ x: s.x, y: s.y - 14, zoom: this.playerTarget() }, WORLD, this.clear(), SLACK) : null;
  }

  private land(view: View): void {
    this.path = undefined;
    this.cutting = undefined;
    this.veil = 0;
    this.sx.reset(view.x);
    this.sy.reset(view.y);
    this.sz.reset(Math.log(view.zoom));
    this.apply();
  }

  /** Stop dead where we are (stills, reduced motion switched on). */
  halt(): void {
    this.path = undefined;
    this.cutting = undefined;
    this.veil = 0;
    this.fling = { x: 0, y: 0 };
    const v = this.view;
    this.shot = { ...v, zoom: crispZoom(v.zoom, RENDER_DPR) };
    this.land(this.shot);
  }

  /* ── Changing hands ───────────────────────────────────────── */

  private take(mode: CameraMode): void {
    if (mode === this.mode) return;
    this.mode = mode;
    this.path = undefined;
    this.cutting = undefined;
    this.veil = 0;
    this.scene.events.emit("camera-mode", mode);
  }

  /** Hand the camera back to the story, wherever it is now. */
  resume(opts: MoveOptions = {}): void {
    if (this.subject) {
      this.take("player");
      this.playerZoom = null;
      return;
    }
    this.take("story");
    this.settle(this.shot, { ms: 900, ...opts });
  }

  hold(): void { this.take("still"); }

  /** Walk beside someone. Null lets go. */
  follow(subject: (() => Subject | null) | null, mode: "player" | "story" = "player"): void {
    this.subject = mode === "player" ? subject ?? undefined : this.subject;
    if (mode === "player") this.take(subject ? "player" : "story");
  }

  private userMoved(): void {
    this.userAt = this.now;
    if (this.mode !== "still") this.take("free");
  }

  /** One step closer or further, about the centre or a point on screen. */
  zoomBy(direction: -1 | 1, opts: { immediate?: boolean; about?: Pt } = {}): void {
    const from = this.mode === "player" ? this.playerTarget() : crispZoom(Math.exp(this.zoomGoal()), RENDER_DPR);
    const css = from / RENDER_DPR;
    const step = css < 2 ? 0.5 : 1;
    const raw = direction > 0 ? css + (RENDER_DPR >= 1.5 ? step : 1) : css - (RENDER_DPR >= 1.5 ? (css <= 2 ? 0.5 : 1) : 1);
    const floor = this.wideView().zoom / RENDER_DPR;
    const next = crispZoom(Phaser.Math.Clamp(raw, Math.min(1, floor), USER_MAX) * RENDER_DPR, RENDER_DPR);
    if (this.mode === "player") {
      this.playerZoom = next;
      return;
    }
    const about = opts.about;
    const before = about ? this.toWorld(about) : null;
    this.wide = false;
    this.userMoved();
    let to: View = { x: this.shot.x, y: this.shot.y, zoom: next };
    if (before && about) {
      // Keep whatever is under the pointer under the pointer.
      const c = this.clear();
      to = { x: before.x - (about.x - (c.x + c.width / 2)) / next, y: before.y - (about.y - (c.y + c.height / 2)) / next, zoom: next };
    } else {
      const v = this.view;
      to = { ...to, x: v.x, y: v.y };
    }
    this.shot = clampView(to, WORLD, this.clear(), SLACK);
    this.halfLife = 0.09;
    if (opts.immediate || reducedMotion()) this.land(this.shot);
  }

  private zoomGoal(): number { return Math.log(this.path?.to.zoom ?? this.shot.zoom); }

  /* ── Every frame ──────────────────────────────────────────── */

  update(ms: number, now: number): void {
    this.now = now;
    const dt = Math.min(0.1, ms / 1000);
    if (this.mode === "still") return this.apply();
    if (this.mode === "free" && !this.subject && now - this.userAt > RETURN_AFTER_MS && !this.drag) {
      this.scene.events.emit("camera-idle");
    }
    if (this.cutting) this.advanceCut(ms);
    else if (this.mode === "player" && this.subject) this.trail(dt);
    else if (this.path) this.advancePath(ms);
    else {
      if (this.mode === "free" && !this.drag?.moved) this.advanceFling(dt);
      if (this.cover && this.mode === "story" && !reducedMotion()) this.wander(now);
      this.sx.step(this.shot.x, this.halfLife, dt);
      this.sy.step(this.shot.y, this.halfLife, dt);
      this.sz.step(Math.log(this.shot.zoom), this.halfLife, dt);
    }
    this.apply();
  }

  private wander(now: number): void {
    const home = this.wideView();
    this.shot = { ...home, x: home.x + Math.sin(now / DRIFT_MS) * DRIFT };
    this.halfLife = 1.4;
  }

  private advancePath(ms: number): void {
    const p = this.path as NonNullable<typeof this.path>;
    p.t += ms / p.ms;
    const v = p.at(easeInOut(Math.min(1, p.t)));
    this.sx.reset(v.x);
    this.sy.reset(v.y);
    this.sz.reset(Math.log(v.zoom));
    if (p.t >= 1) this.path = undefined;
  }

  /** 160 ms closing, 120 ms of page, 220 ms opening on a camera at rest. */
  private advanceCut(ms: number): void {
    const c = this.cutting as NonNullable<typeof this.cutting>;
    const before = c.t;
    c.t += ms;
    if (before < 160 && c.t >= 160) {
      c.covered?.();
      const to = c.to ?? this.besideSubject() ?? this.view;
      this.shot = to;
      this.sx.reset(to.x);
      this.sy.reset(to.y);
      this.sz.reset(Math.log(to.zoom));
    }
    this.veil = c.t < 160 ? c.t / 160 : c.t < 280 ? 1 : Math.max(0, 1 - (c.t - 280) / 220);
    if (c.t >= 500) {
      this.cutting = undefined;
      this.veil = 0;
    }
  }

  private playerTarget(): number {
    return this.playerZoom ?? crispZoom(this.size("group") * RENDER_DPR, RENDER_DPR);
  }

  /** Follow a body with a little look-ahead and a small patch of stillness. */
  private trail(dt: number): void {
    const s = this.subject?.();
    if (!s) return;
    const zoom = this.playerTarget();
    const clear = this.clear();
    const ahead = (v: number | undefined) => Phaser.Math.Clamp((v ?? 0) * 0.35, -28, 28);
    const dead = (at: number, goal: number, span: number) => {
      const reach = span / zoom / 2;
      return Math.abs(goal - at) <= reach ? at : goal - Math.sign(goal - at) * reach;
    };
    const gx = dead(this.shot.x, s.x + ahead(s.vx), clear.width * 0.08);
    const gy = dead(this.shot.y, s.y - 14 + ahead(s.vy), clear.height * 0.07);
    this.shot = clampView({ x: gx, y: gy, zoom }, WORLD, clear, SLACK);
    this.wide = false;
    if (reducedMotion()) return this.land(this.shot);
    this.sx.step(this.shot.x, 0.2, dt);
    this.sy.step(this.shot.y, 0.2, dt);
    this.sz.step(Math.log(zoom), 0.24, dt);
  }

  private advanceFling(dt: number): void {
    const speed = Math.hypot(this.fling.x, this.fling.y);
    if (speed < 4) return;
    const v = this.view;
    this.shot = clampView({ x: this.shot.x + this.fling.x * dt, y: this.shot.y + this.fling.y * dt, zoom: v.zoom }, WORLD, this.clear(), SLACK);
    const keep = Math.exp(-dt / 0.22);
    this.fling = { x: this.fling.x * keep, y: this.fling.y * keep };
  }

  private apply(): void {
    const { width, height } = this.canvas();
    const clear = this.clear();
    const zoom = this.view.zoom;
    this.cam.setZoom(zoom);
    // The subject sits at the centre of the clear area, not of the canvas.
    const offX = (clear.x + clear.width / 2 - width / 2) / zoom;
    const offY = (clear.y + clear.height / 2 - height / 2) / zoom;
    const snap = (v: number) => Math.round(v * zoom) / zoom;
    this.cam.setScroll(snap(this.sx.value - offX - width / 2), snap(this.sy.value - offY - height / 2));
  }

  toWorld(p: Pt): Pt {
    const { width, height } = this.canvas();
    const zoom = this.cam.zoom;
    return {
      x: this.cam.scrollX + width / 2 + (p.x - width / 2) / zoom,
      y: this.cam.scrollY + height / 2 + (p.y - height / 2) / zoom,
    };
  }

  /* ── The visitor's hand ───────────────────────────────────── */

  private listen(): void {
    const input = this.scene.input;
    input.addPointer(2);
    const on = (event: string, fn: (...args: never[]) => void) => {
      input.on(event, fn);
      this.off.push(() => input.off(event, fn));
    };
    let wheel = 0;
    on("wheel", (p: Phaser.Input.Pointer, _over: unknown, _dx: number, dy: number) => {
      // Trackpads send many small deltas: gather them into whole steps.
      wheel += dy;
      if (Math.abs(wheel) < 40) return;
      this.zoomBy(wheel > 0 ? -1 : 1, { about: { x: p.x, y: p.y } });
      wheel = 0;
    });
    on("pointerdown", (p: Phaser.Input.Pointer, over: unknown[]) => {
      if (this.subject) return;
      if (this.isPinching()) return this.beginPinch();
      this.fling = { x: 0, y: 0 };
      this.drag = { id: p.id, x: p.x, y: p.y, moved: false, at: this.now };
      const clicks = (p.event as MouseEvent | undefined)?.detail ?? 0;
      if (clicks === 2 && over.length === 0) this.zoomBy(1, { about: { x: p.x, y: p.y } });
    });
    on("pointermove", (p: Phaser.Input.Pointer) => {
      if (this.subject) return;
      if (this.isPinching()) return this.movePinch();
      const d = this.drag;
      if (!d || !p.isDown || p.id !== d.id) return;
      const dx = p.x - d.x;
      const dy = p.y - d.y;
      if (!d.moved && Math.hypot(dx, dy) < DRAG_PX * RENDER_DPR) return;
      const gap = Math.max(8, this.now - d.at) / 1000;
      Object.assign(d, { moved: true, x: p.x, y: p.y, at: this.now });
      this.userMoved();
      this.wide = false;
      const v = this.view;
      this.shot = clampView({ x: v.x - dx / v.zoom, y: v.y - dy / v.zoom, zoom: v.zoom }, WORLD, this.clear(), SLACK);
      this.sx.reset(this.shot.x);
      this.sy.reset(this.shot.y);
      const mix = 0.5;
      this.fling = {
        x: this.fling.x * mix + (-dx / v.zoom / gap) * (1 - mix),
        y: this.fling.y * mix + (-dy / v.zoom / gap) * (1 - mix),
      };
    });
    const up = () => {
      if (this.pinch && !this.isPinching()) this.endPinch();
      const d = this.drag;
      this.drag = undefined;
      if (!d?.moved) return;
      // Still for a moment before letting go: they meant it to stay there.
      if (this.now - d.at > 90 || reducedMotion()) this.fling = { x: 0, y: 0 };
      this.halfLife = 0.12;
    };
    on("pointerup", up);
    on("pointerupoutside", up);
  }


  private isPinching(): boolean {
    const { pointer1: a, pointer2: b } = this.scene.input;
    return Boolean(a?.isDown && b?.isDown);
  }

  private spread(): number {
    const { pointer1: a, pointer2: b } = this.scene.input;
    return Math.hypot(a.x - b.x, a.y - b.y);
  }

  private beginPinch(): void {
    this.drag = undefined;
    this.pinch = { dist: Math.max(1, this.spread()), zoom: this.view.zoom };
    this.userMoved();
    this.wide = false;
  }

  private movePinch(): void {
    if (!this.pinch) return this.beginPinch();
    this.userMoved();
    const { pointer1: a, pointer2: b } = this.scene.input;
    const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    const world = this.toWorld(mid);
    const floor = Math.min(RENDER_DPR, this.wideView().zoom);
    const zoom = Phaser.Math.Clamp(this.pinch.zoom * (this.spread() / this.pinch.dist), floor, USER_MAX * RENDER_DPR);
    const c = this.clear();
    this.shot = clampView({
      x: world.x - (mid.x - (c.x + c.width / 2)) / zoom, y: world.y - (mid.y - (c.y + c.height / 2)) / zoom, zoom,
    }, WORLD, c, SLACK);
    this.sx.reset(this.shot.x);
    this.sy.reset(this.shot.y);
    this.sz.reset(Math.log(zoom));
  }

  private endPinch(): void {
    this.pinch = undefined;
    this.halfLife = 0.12;
    this.shot = clampView({ ...this.view, zoom: crispZoom(this.view.zoom, RENDER_DPR) }, WORLD, this.clear(), SLACK);
  }

  destroy(): void {
    for (const off of this.off) off();
    this.off.length = 0;
  }
}
