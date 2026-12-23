/**
 * PlayerSprite — you, on foot.
 *
 * The same body as everyone else in town, steered by keys, by a held finger
 * or by a tap. It leans into a step, slides along a wall instead of running
 * at it, and stops when it is actually stopped. Conversations are always
 * asked for, never sprung: E, a tap on someone, or their card.
 */
import Phaser from "phaser";
import { isInteractiveTarget } from "../lib/interactiveTarget";
import { AgentSprite, type MoveOptions } from "./AgentSprite";
import { WORLD_H, WORLD_MARGIN, WORLD_W, type Pt } from "./NavGrid";
import { facingOf } from "./people/gait";
import type { Look } from "./people/look";

/** The one conversational distance: the card appears and E works inside it. */
export const INTERACTION_RADIUS = 56;
const DOOR_RADIUS = 44;
/** A little brisker than the locals: the visitor has places to be. */
const PACE = 62;
const RUN = 1.6;
const START = 640;
const SETTLE = 900;
/** Feet are this wide when they meet a wall. */
const GIRTH = 6;
/** A finger held this long steers instead of tapping. */
const HOLD_MS = 190;

export interface PlayerConfig {
  id: string;
  name: string;
  look: Look;
}

/** What the player's body needs to know about the town around it. */
export interface PlayerWorld {
  blocked(x: number, y: number, pad: number): boolean;
  nearestResident(x: number, y: number, radius: number): AgentSprite | null;
  nearestDoor(x: number, y: number, radius: number): string | null;
}

export class PlayerSprite extends AgentSprite {
  inputEnabled = true;
  private readonly keys: Partial<Record<"up" | "down" | "left" | "right" | "w" | "a" | "s" | "d" | "shift", Phaser.Input.Keyboard.Key>> = {};
  private vx = 0;
  private vy = 0;
  private stuck = false;
  private finger?: { id: number; at: number; x: number; y: number };
  private nearby: AgentSprite | null = null;
  private door: string | null = null;
  private readonly dispose: Array<() => void> = [];

  constructor(scene: Phaser.Scene, x: number, y: number, cfg: PlayerConfig, private readonly world: PlayerWorld) {
    super(scene, x, y, { id: cfg.id, name: cfg.name, look: cfg.look });
    this.isPlayer = true;
    this.listen(scene);
  }

  private listen(scene: Phaser.Scene): void {
    const kb = scene.input.keyboard;
    if (kb) {
      // Captured keys never reach a focused chat box, so nothing is captured;
      // `drive` checks what has focus instead.
      kb.disableGlobalCapture();
      const KC = Phaser.Input.Keyboard.KeyCodes;
      for (const [name, code] of Object.entries({
        up: KC.UP, down: KC.DOWN, left: KC.LEFT, right: KC.RIGHT, w: KC.W, a: KC.A, s: KC.S, d: KC.D, shift: KC.SHIFT,
      })) this.keys[name as keyof PlayerSprite["keys"]] = kb.addKey(code, false);
      const act = () => { if (!isInteractiveTarget(document.activeElement)) this.interact(); };
      kb.on("keydown-E", act);
      kb.on("keydown-ENTER", act);
      this.dispose.push(() => { kb.off("keydown-E", act); kb.off("keydown-ENTER", act); });
    }
    const down = (p: Phaser.Input.Pointer, over: unknown[] = []) => {
      if (this.inputEnabled && over.length === 0) this.finger = { id: p.id, at: scene.time.now, x: p.worldX, y: p.worldY };
    };
    const move = (p: Phaser.Input.Pointer) => {
      if (this.finger?.id === p.id) Object.assign(this.finger, { x: p.worldX, y: p.worldY });
    };
    const up = (p: Phaser.Input.Pointer) => { if (this.finger?.id === p.id) this.finger = undefined; };
    const input = scene.input;
    for (const [event, fn] of [["pointerdown", down], ["pointermove", move], ["pointerup", up], ["pointerupoutside", up]] as const) {
      input.on(event, fn);
      this.dispose.push(() => input.off(event, fn));
    }
  }

  /** Is a finger being held to steer (as opposed to a tap in progress)? */
  get steering(): boolean { return Boolean(this.finger && this.scene.time.now - this.finger.at > HOLD_MS); }

  private wish(): Pt {
    const down = (...names: Array<keyof PlayerSprite["keys"]>) => names.some((n) => this.keys[n]?.isDown);
    let x = Number(down("right", "d")) - Number(down("left", "a"));
    let y = Number(down("down", "s")) - Number(down("up", "w"));
    if (x === 0 && y === 0 && this.steering && this.finger) {
      const dx = this.finger.x - this.x;
      const dy = this.finger.y - (this.y - 12);
      if (Math.hypot(dx, dy) > 14) { x = dx; y = dy; }
    }
    const len = Math.hypot(x, y);
    return len > 0 ? { x: x / len, y: y / len } : { x: 0, y: 0 };
  }

  protected override drive(ms: number): void {
    const free = this.inputEnabled && !isInteractiveTarget(document.activeElement);
    const wish = free ? this.wish() : { x: 0, y: 0 };
    if (this.isMoving) {
      // A scripted walk (a tap, an approach) yields to any direct input.
      if (wish.x === 0 && wish.y === 0) return;
      this.stopWalk(true);
    }
    const dt = Math.min(0.05, ms / 1000);
    const pace = PACE * (this.keys.shift?.isDown ? RUN : 1);
    const rate = (wish.x || wish.y ? START : SETTLE) * dt;
    const toward = (v: number, goal: number) => (Math.abs(goal - v) <= rate ? goal : v + Math.sign(goal - v) * rate);
    this.vx = toward(this.vx, wish.x * pace);
    this.vy = toward(this.vy, wish.y * pace);
    if (this.vx === 0 && this.vy === 0) {
      this.stuck = false;
      return;
    }
    const before = { x: this.x, y: this.y };
    this.slideTo(this.vx * dt, this.vy * dt);
    this.stuck = Math.hypot(this.x - before.x, this.y - before.y) < 0.08;
    if (wish.x || wish.y) this.currentDirection = facingOf(wish.x, wish.y, this.currentDirection);
  }

  /** Move with a shoulder along whatever is in the way. */
  private slideTo(dx: number, dy: number): void {
    const open = (x: number, y: number) =>
      x >= WORLD_MARGIN * 0.5 && x <= WORLD_W - WORLD_MARGIN * 0.5 && y >= WORLD_MARGIN * 0.5 && y <= WORLD_H - WORLD_MARGIN * 0.5
      && (!this.world.blocked(x, y, GIRTH) || this.world.blocked(this.x, this.y, GIRTH));
    let { x, y } = this;
    if (open(x + dx, y)) x += dx;
    if (open(x, y + dy)) y += dy;
    if (x === this.x && y === this.y) {
      // Caught on a corner: ease round it if there is a way within a step.
      const [px, py] = Math.abs(dx) > Math.abs(dy) ? [0, 1] : [1, 0];
      const step = Math.max(Math.abs(dx), Math.abs(dy));
      for (const side of [1, -1]) {
        for (const reach of [4, 8]) {
          if (open(x + dx + px * side * reach, y + dy + py * side * reach) && open(x + px * side * step, y + py * side * step)) {
            this.setPosition(x + px * side * step, y + py * side * step);
            return;
          }
        }
      }
    }
    this.setPosition(x, y);
  }

  override tick(ms: number, now: number): void {
    super.tick(ms, now);
    this.syncDepth();
    this.lookAround();
  }

  /** Moving, by hand or along a path. */
  override isWalking(): boolean {
    return this.isMoving || (!this.stuck && (this.vx !== 0 || this.vy !== 0));
  }

  velocity(): Pt {
    if (!this.isMoving) return { x: this.vx, y: this.vy };
    const h = this.getWalkVector();
    return h ? { x: h.x * PACE, y: h.y * PACE } : { x: 0, y: 0 };
  }

  override walkPath(path: Pt[], onComplete?: () => void, opts?: MoveOptions): void {
    this.vx = 0;
    this.vy = 0;
    super.walkPath(path, onComplete, { speed: PACE, ...opts });
  }

  private lookAround(): void {
    const who = this.world.nearestResident(this.x, this.y, INTERACTION_RADIUS);
    if (who !== this.nearby) {
      if (this.nearby?.active) this.nearby.setProximityHighlight(false);
      this.nearby = who;
      who?.setProximityHighlight(true);
      this.scene.events.emit("proximity-agent", who?.agentId ?? null);
    }
    const door = this.world.nearestDoor(this.x, this.y, DOOR_RADIUS);
    if (door !== this.door) {
      this.door = door;
      this.scene.events.emit("proximity-landmark", door);
    }
  }

  get nearbyId(): string | null { return this.nearby?.agentId ?? null; }

  private interact(): void {
    if (!this.inputEnabled) return;
    if (this.nearby) {
      this.faceToward(this.nearby.x, this.nearby.y);
      this.nearby.respondToInteractRequest(this.x, this.y);
      this.scene.events.emit("player-interact", this.nearby.agentId);
    } else if (this.door) {
      this.currentDirection = "up";
      this.scene.events.emit("player-visit", this.door);
    }
  }

  override destroy(fromScene?: boolean): void {
    for (const off of this.dispose) off();
    this.dispose.length = 0;
    if (!fromScene && this.nearby?.active) this.nearby.setProximityHighlight(false);
    super.destroy(fromScene);
  }
}
