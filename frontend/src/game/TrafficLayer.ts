/**
 * TrafficLayer — a car or two on the main road.
 *
 * The map's `traffic` object layer gives lane polylines (world px, lane
 * centres, edge to edge) and stop lines (a point just before each crosswalk
 * band, flagged when a signal governs it). Cars are stamp sprites from the
 * modern kit that pull away and brake like something with weight, stop when a
 * resident's feet are in the lane ahead or the signal ahead is red for their
 * axis, leave at the map edge and come back a while later. Parked cars are tiles;
 * this layer only owns the moving ones. Reduced motion → nothing moves.
 */
import Phaser from "phaser";
import { ensureStampTexture } from "./SceneAmbience";
import { reducedMotion } from "../lib/motion";
import type { Pt } from "./NavGrid";

export type LaneDir = "e" | "w" | "n" | "s";
export interface TrafficLane { dir: LaneDir; road: string; points: Pt[]; /** Both ends touch the map edge. */ through?: boolean }
export interface StopLine { x: number; y: number; axis: "h" | "v"; signal: boolean }
/** Top-left of the tile cell a signal head hangs in. */
export interface SignalAnchor { x: number; y: number; axis: "h" | "v" }

interface Car {
  /** Which car this is: it sounds the same all the way down the street. */
  id: string;
  sprite: Phaser.GameObjects.Image;
  lane: TrafficLane;
  /** Distance travelled along the lane polyline (px). */
  s: number;
  /** px per second. */
  v: number;
  length: number;
  waitMs: number;
  model: string;
}

/** Town speed: about 25 mph at this scale would blur, so call it a crawl. */
const CRUISE = 62;
const PULL_AWAY = 46;
const BRAKE = 130;
/** Stopping distance at cruising speed, and a car's own bonnet. */
const LOOK_AHEAD = 40;
const LANE_HALF = 10;
const SIGNAL_PERIOD_MS = 9000;
/** Longest single step: braking distances stay true on a slow device. */
const STEP_MS = 100;
/** What people here drive. */
const MODELS = [
  "car_red", "hatch_blue", "car_silver", "pickup_green", "car_white", "hatch_green", "van_white", "car_blue", "hatch_red", "pickup_silver", "car_green", "van_blue",
];

function laneLength(points: Pt[]): number {
  let len = 0;
  for (let i = 1; i < points.length; i++) len += Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
  return len;
}

function pointAt(points: Pt[], s: number): { p: Pt; heading: Pt } {
  let acc = 0;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    if (s <= acc + len || i === points.length - 1) {
      const t = Math.max(0, Math.min(1, (s - acc) / len));
      return { p: { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }, heading: { x: (b.x - a.x) / len, y: (b.y - a.y) / len } };
    }
    acc += len;
  }
  return { p: points[0], heading: { x: 1, y: 0 } };
}

export class TrafficLayer {
  private cars: Car[] = [];
  private serial = 0;
  private signalAccum = 0;
  private nsGreen = true;
  private paused = false;
  private lamps = false;
  private readonly count: number;
  private readonly heads: Array<{ image: Phaser.GameObjects.Image; axis: "h" | "v" }> = [];
  /** Lanes cars may use: edge-to-edge ones when the map has any (no pop-in). */
  private readonly usable: TrafficLane[];

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly lanes: TrafficLane[],
    private readonly stops: StopLine[],
    signals: SignalAnchor[],
    private readonly opts: { population: number; bodies: () => Array<{ x: number; y: number; active: boolean }> },
  ) {
    const through = lanes.filter((l) => l.through);
    const pool = through.length > 0 ? through : lanes;
    // The main road: only lanes at least 60% as long as the longest.
    const longest = Math.max(0, ...pool.map((l) => laneLength(l.points)));
    this.usable = pool.filter((l) => laneLength(l.points) >= longest * 0.6);
    this.count = this.usable.length === 0 ? 0 : (opts.population > 30000 ? 2 : 1);
    for (let i = 0; i < this.count; i++) this.spawn(6000 + i * 9000);
    // The head is the top tile of a post three tall; the post is on the map.
    for (const s of signals) {
      const key = ensureStampTexture(scene, "signal");
      if (key) this.heads.push({ image: scene.add.image(s.x, s.y, key).setOrigin(0).setCrop(0, 0, 16, 16).setDepth(100 + s.y + 48), axis: s.axis });
    }
    this.applySignal();
  }

  pause(on = true) { this.paused = on; }

  destroy() {
    for (const c of this.cars) c.sprite.destroy();
    for (const h of this.heads) h.image.destroy();
    this.cars = [];
    this.heads.length = 0;
  }

  private spawn(waitMs: number) {
    const lane = this.usable[Math.floor(Math.random() * this.usable.length)];
    const model = MODELS[Math.floor(Math.random() * MODELS.length)];
    const key = this.carTexture(lane, model);
    if (!key) return;
    const start = pointAt(lane.points, 0);
    const sprite = this.scene.add.image(start.p.x, start.p.y, key).setVisible(false);
    this.point(sprite, lane);
    this.cars.push({ id: `car-${++this.serial}`, sprite, lane, model, s: 0, v: 0, length: laneLength(lane.points), waitMs });
  }

  /** Seen from the side, from the front, or from behind. */
  private carTexture(lane: TrafficLane, model: string): string | null {
    const view = lane.dir === "n" ? "n" : lane.dir === "s" ? "v" : "h";
    return ensureStampTexture(this.scene, `${model}_${view}`, this.lamps);
  }

  /** Headlamps go on with the street's. */
  setLamps(level: number): void {
    const on = level > 0.3;
    if (on === this.lamps) return;
    this.lamps = on;
    for (const car of this.cars) {
      const key = this.carTexture(car.lane, car.model);
      if (key) car.sprite.setTexture(key);
    }
  }

  /** The wheels, not the roof, keep to the middle of the lane. */
  private point(sprite: Phaser.GameObjects.Image, lane: TrafficLane): void {
    const side = lane.dir === "e" || lane.dir === "w";
    sprite.setFlipX(lane.dir === "w").setOrigin(0.5, side ? 0.64 : 0.69);
  }

  /** Green for the north–south lanes, red for east–west, and vice versa. */
  private applySignal() {
    for (const h of this.heads) {
      const go = h.axis === "v" ? this.nsGreen : !this.nsGreen;
      const key = ensureStampTexture(this.scene, go ? "signal_green" : "signal");
      if (key) h.image.setTexture(key).setCrop(0, 0, 16, 16);
    }
  }

  private blockedAhead(car: Car, p: Pt, heading: Pt): boolean {
    // A resident's feet inside the lane ahead.
    for (const b of this.opts.bodies()) {
      if (!b.active) continue;
      const rx = b.x - p.x;
      const ry = b.y - p.y;
      const along = rx * heading.x + ry * heading.y;
      if (along < -6 || along > LOOK_AHEAD) continue;
      const across = Math.abs(rx * heading.y - ry * heading.x);
      if (across <= LANE_HALF + 6) return true;
    }
    // A red signal at a stop line just ahead.
    const axis: "h" | "v" = heading.x !== 0 ? "h" : "v";
    for (const st of this.stops) {
      if (st.axis !== axis || !st.signal) continue;
      const rx = st.x - p.x;
      const ry = st.y - p.y;
      const along = rx * heading.x + ry * heading.y;
      if (along < 0 || along > 22) continue;
      const across = Math.abs(rx * heading.y - ry * heading.x);
      if (across > 24) continue;
      const green = axis === "v" ? this.nsGreen : !this.nsGreen;
      if (!green) return true;
    }
    return false;
  }

  update(delta: number) {
    if (this.count === 0 || this.paused || reducedMotion()) return;
    for (let left = delta; left > 0; left -= STEP_MS) this.step(Math.min(STEP_MS, left));
  }

  private step(delta: number) {
    this.signalAccum += delta;
    if (this.signalAccum >= SIGNAL_PERIOD_MS) {
      this.signalAccum = 0;
      this.nsGreen = !this.nsGreen;
      this.applySignal();
    }
    const dt = delta / 1000;
    for (const car of this.cars) {
      if (car.waitMs > 0) {
        car.waitMs -= delta;
        if (car.waitMs <= 0) {
          car.lane = this.usable[Math.floor(Math.random() * this.usable.length)];
          car.length = laneLength(car.lane.points);
          car.s = 0;
          car.v = CRUISE;
          const key = this.carTexture(car.lane, car.model);
          if (key) car.sprite.setTexture(key);
          this.point(car.sprite, car.lane);
          const start = pointAt(car.lane.points, 0).p;
          car.sprite.setPosition(start.x, start.y);
          car.sprite.setVisible(true);
        }
        continue;
      }
      const here = pointAt(car.lane.points, car.s);
      const stop = this.blockedAhead(car, here.p, here.heading);
      car.v = stop ? Math.max(0, car.v - BRAKE * dt) : Math.min(CRUISE, car.v + PULL_AWAY * dt);
      car.s += car.v * dt;
      if (car.s >= car.length) {
        car.sprite.setVisible(false);
        car.waitMs = 6000 + Math.random() * 14000;
        continue;
      }
      const at = pointAt(car.lane.points, car.s);
      car.sprite.setPosition(at.p.x, at.p.y).setDepth(100 + at.p.y + 10);
    }
  }

  /** Cars on the road now, with the way each is pointing. */
  moving(): Array<{ id: string; sprite: Phaser.GameObjects.Image; heading: Pt }> {
    return this.cars.filter((c) => c.waitMs <= 0).map((c) => ({ id: c.id, sprite: c.sprite, heading: pointAt(c.lane.points, c.s).heading }));
  }
}
