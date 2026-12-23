/**
 * Passersby — strangers with somewhere to be.
 *
 * In along one road, through town on the pavement, a pause at the platform
 * or the notice board, out along another. Where there is a train, some come
 * on it and some leave with it. A few by day and hardly anyone late, so an
 * empty street at midnight means something. They keep out of each other's
 * way: nobody reads the board through somebody else.
 */
import Phaser from "phaser";
import { fnv1a, mulberry32 } from "../../lib/hash";
import { AgentSprite, type Direction } from "../AgentSprite";
import { isRestingHour } from "../DayPart";
import type { Pt } from "../NavGrid";
import { PASSERBY_LOOKS } from "../people/look";
import { reducedMotion } from "../../lib/motion";
import type { TownMap } from "./TownMap";

/** Nobody waits for a train closer than this to somebody they do not know. */
const ELBOW_ROOM = 26;

export class Passersby {
  readonly bodies: AgentSprite[] = [];
  /** Where they stop to read when there is news up. */
  board: Pt | null = null;
  private serial = 0;
  private started = false;
  private hour = 12;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly map: TownMap,
    private readonly townId: string,
    private readonly population: number,
    /** Is anybody else standing here, or on their way here? */
    private readonly occupied: (x: number, y: number, clearance: number, except: AgentSprite) => boolean,
  ) {}

  start(): void {
    this.started = true;
    this.setHour(this.hour);
  }

  setHour(hour: number): void {
    this.hour = hour;
    if (!this.started) return;
    const want = isRestingHour(hour)
      ? (this.population > 20_000 ? 1 : 0)
      : Phaser.Math.Clamp(1 + Math.floor(this.population / 12_000), 1, 5);
    const live = this.bodies.filter((b) => b.active && !b.getData("last"));
    for (let i = live.length; i < want; i++) this.spawn();
    for (let i = want; i < live.length; i++) live[i].setData("last", true);
  }

  /** Night: strangers are somewhere else by morning. */
  nightfall(): void {
    for (const body of this.bodies.splice(0)) {
      this.scene.tweens.killTweensOf(body);
      this.scene.tweens.add({ targets: body, alpha: 0, duration: 420, onComplete: () => body.destroy() });
    }
    this.started = false;
  }

  private spawn(): void {
    const ways = this.map.ways();
    if (ways.length === 0) return;
    const rng = mulberry32(fnv1a(`stranger|${this.townId}|${this.serial}`));
    const from = ways[Math.floor(rng() * ways.length)];
    const body = this.stranger(from, rng);
    this.scene.time.delayedCall(rng() * 6000, () => this.cross(body, from));
  }

  private stranger(at: Pt, rng: () => number): AgentSprite {
    const body = new AgentSprite(this.scene, at.x, at.y, {
      id: `ambient-${this.serial++}`, name: "", ambient: true, look: PASSERBY_LOOKS[Math.floor(rng() * PASSERBY_LOOKS.length)],
    });
    body.setPathResolver((a, b, o) => this.map.route(a, b, o));
    body.setVisible(false);
    this.bodies.push(body);
    return body;
  }

  /** The train is in: up to `count` people step out, each by a door of their
   *  own, and walk into town. They live here, so nobody sees them twice. */
  alight(doors: readonly Pt[], count: number): void {
    if (!this.started || doors.length === 0) return;
    const rng = mulberry32(fnv1a(`train|${this.townId}|${this.serial}`));
    const first = Math.floor(rng() * doors.length);
    for (let i = 0; i < Math.min(count, doors.length); i++) {
      const door = doors[(first + i) % doors.length];
      const body = this.stranger(door, rng);
      body.setData("last", true);
      this.scene.time.delayedCall(500 + i * 900 + rng() * 500, () => this.cross(body, door, true));
    }
  }

  /** The train is about to leave, and whoever was waiting for it goes. */
  leaveBy(doors: readonly Pt[]): void {
    if (doors.length === 0) return;
    for (const body of this.bodies) {
      const wait = body.getData("platform") as Phaser.Time.TimerEvent | undefined;
      if (!wait || !body.active || body.isWalking()) continue;
      const door = [...doors].sort((a, b) => Math.hypot(a.x - body.x, a.y - body.y) - Math.hypot(b.x - body.x, b.y - body.y))[0];
      wait.remove(false);
      body.setData("platform", undefined);
      this.map.spots.release(body.agentId);
      body.moveToPosition(door.x, door.y, () => this.gone(body), { arriveFacing: "down", within: 2600 });
    }
  }

  /** Out of sight. Back along some road before long, or not at all. */
  private gone(body: AgentSprite): void {
    const done = () => {
      body.setVisible(false).setAlpha(1);
      if (body.getData("last")) {
        this.bodies.splice(this.bodies.indexOf(body), 1);
        body.destroy();
        return;
      }
      const ways = this.map.ways();
      this.scene.time.delayedCall(7000 + Math.random() * 15_000, () => this.cross(body, ways[Math.floor(Math.random() * ways.length)] ?? { x: body.x, y: body.y }));
    };
    if (reducedMotion()) done();
    else this.scene.tweens.add({ targets: body, alpha: 0, duration: 500, onComplete: done });
  }

  private cross(body: AgentSprite, from: Pt, offTrain = false): void {
    // Night may have fallen since they made up their mind to go.
    if (!body.active || !this.bodies.includes(body)) return;
    const ways = this.map.ways();
    const { tweens, time } = this.scene;
    const again = (ms: number) => time.delayedCall(ms, () => this.cross(body, ways[Math.floor(Math.random() * ways.length)] ?? from));
    const exits = this.map.waysFrom(from.x, from.y).filter((p) => Math.hypot(p.x - from.x, p.y - from.y) > 120);
    const exit = exits[Math.floor(Math.random() * exits.length)];
    // Nowhere to go from here, or somebody is just coming in: another road,
    // or one more moment by the door.
    if (!exit || this.occupied(from.x, from.y, 24, body)) {
      if (offTrain && exit) time.delayedCall(900, () => this.cross(body, from, true));
      else if (ways.length > 1) again(4000 + Math.random() * 4000);
      return;
    }
    tweens.killTweensOf(body);
    body.setPosition(from.x, from.y).setVisible(true);
    if (reducedMotion()) body.setAlpha(1);
    else { body.setAlpha(0); tweens.add({ targets: body, alpha: 1, duration: 500 }); }

    const leave = () => body.active && body.moveToPosition(exit.x, exit.y, () => this.gone(body));
    if (offTrain) return void leave();
    // Somebody may have come to stand there in the meantime: then they go on.
    const pause = (at: Pt & { facing?: Direction }, ms: number, then: () => void, on?: (wait: Phaser.Time.TimerEvent) => void) =>
      body.moveToPosition(at.x, at.y, () => {
        if (this.occupied(at.x, at.y, ELBOW_ROOM, body)) return then();
        const wait = time.delayedCall(ms, then);
        on?.(wait);
      }, { arriveFacing: at.facing });
    const { spots } = this.map;
    const station = this.map.landmarks.find((l) => spots.spotsOf(l.name, "platform").length > 0);
    const platform = station && spots.reserve(station.name, body.agentId, ["platform"], { apron: this.map.doors.get(station.name) });
    const onward = () => {
      if (!body.active) return;
      const done = () => { body.setData("platform", undefined); spots.release(body.agentId); leave(); };
      if (platform && !platform.overflow && !this.occupied(platform.x, platform.y, ELBOW_ROOM, body)) pause(platform, 3500 + Math.random() * 6000, done, (wait) => body.setData("platform", wait));
      else done();
    };
    const place = this.board && this.beside(this.board, body);
    if (place) pause({ ...place, facing: "up" }, 4500, onward);
    else onward();
  }

  /** Room for one more in front of the board, if there is any. */
  private beside(at: Pt, body: AgentSprite): Pt | null {
    for (const dx of [0, 20, -20, 40, -40]) {
      const p = { x: at.x + dx, y: at.y };
      if (this.map.isFooting(p.x, p.y) && !this.occupied(p.x, p.y, 18, body)) return p;
    }
    return null;
  }

  destroy(): void {
    for (const b of this.bodies) b.destroy();
    this.bodies.length = 0;
  }
}
