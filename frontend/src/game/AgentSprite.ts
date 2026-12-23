/**
 * AgentSprite — one resident of the town, as a body.
 *
 * The container stands at the resident's feet. Everything it shows is decided
 * once per frame in `tick`: a `Walk` moves it along the pavement, an `Actor`
 * picks the pose, and the painted frame is set. Nothing is faked by squashing
 * a sprite: a nod is a nod, folded arms are folded arms, and a foot that is
 * planted stays where it was put.
 *
 * What a resident says is held by the scene's SpeechBoard and set in real type
 * by the DOM overlay; what they think of the vote is the halo at their feet.
 */
import Phaser from "phaser";
import { stanceTier, type StanceChange, type StanceState, type StanceTier } from "../lib/stance";
import { fnv1a } from "../lib/hash";
import { RENDER_DPR } from "./config";
import type { Pt } from "./NavGrid";
import { reducedMotion } from "../lib/motion";
import { Actor, type Frame, type Gesture, type Stance } from "./people/acting";
import { CastTextures, type Wardrobe } from "./people/castTextures";
import { Walk, WALK_SPEED, facingOf, paceFor } from "./people/gait";
import { WALK_FRAMES } from "./people/poses";
import { HALO_STEPS, contactShadow, haloFrame, haloStep, markFrame, votedSticker, type Mark } from "./people/halo";
import { gesticulate, handsAt, type Phrase } from "./people/hands";
import { deriveLook, type Look } from "./people/look";
import { FEET_Y, FRAME_H as CELL_H } from "./people/painter";
import { SpeechBoard, type SpeechCue, type SpeechKind } from "./people/speech";
import { stageNow } from "./town/clock";

export { WALK_SPEED };

/** Standing height of an average resident, crown to sole, in world px. */
export const BODY_H = 29;
/** Side-by-side distance of a couple at rest. */
const BESIDE = 14;
/** How far behind a partner follows on the move. */
const TRAIL = 15;
/** Contact shadows lie on the lit ground; the rings glow just above it. Both
 *  are under every pair of feet, so nobody's ring paints over a neighbour. */
const SHADOW_DEPTH = 98.5;
/** A finger that moves further than this was not tapping. */
const TAP_SLOP = 8;
const HALO_DEPTH = 99.8;

export type Direction = "down" | "left" | "right" | "up";
export type GestureKind = "nod" | "shake_head" | "shrug" | "laugh" | "point" | "none";
export type AgentActivity =
  | "walking" | "idle" | "working" | "talking" | "eating" | "praying"
  | "sleeping" | "home" | "thinking" | "celebrating" | "voting";
export type BubbleSentiment = "positive" | "negative" | "neutral";
/** How a resident took a news item (backend NewsReaction vocabulary). */
export type EmotionalResponse = "angry" | "hopeful" | "anxious" | "indifferent" | "confused";
export type VoteImpact = "strengthens_current" | "weakens_current" | "changes_mind" | "no_effect";

/** Route a walk through the town's nav grid. `avoid` marks temporary
 *  obstacles (a body standing on the route). null: no route, stay put. */
export type PathResolver = (
  from: Pt,
  to: Pt,
  opts?: { avoid?: Array<{ x: number; y: number; r: number }>; noRoad?: boolean },
) => Pt[] | null;

export interface MoveOptions {
  /** Facing to settle into on arrival (default: the way they were walking). */
  arriveFacing?: Direction;
  /** Cruising speed in px/s (default: this resident's own stride). */
  speed?: number;
  /** Be there within this many ms if a brisk walk can manage it. */
  within?: number;
}

export interface AgentConfig {
  id: string;
  name: string;
  /** Appearance; an ordinary look is derived from the id when omitted. */
  look?: Look;
  /** The second body of a persona written as a couple. */
  partner?: Look | null;
  stance?: StanceState;
  /** A passer-by: no halo, no name, no conversation. */
  ambient?: boolean;
  tier?: "voice" | "neighbor";
  /** A resident of another town, here for the beat. */
  visitorOf?: { town: string; color: string };
}

const GESTURE: Record<Exclude<GestureKind, "none">, Gesture> = {
  nod: "nod", shake_head: "shake", shrug: "shrug", laugh: "laugh", point: "point",
};
const REACTION: Record<EmotionalResponse, { gesture: Gesture; mark?: Mark }> = {
  angry: { gesture: "stern", mark: "anger" },
  anxious: { gesture: "worry", mark: "sweat" },
  hopeful: { gesture: "glad" },
  confused: { gesture: "shrug", mark: "question" },
  indifferent: { gesture: "glance" },
};

/** The furthest anyone goes out of their way for somebody standing in it. */
const DETOUR = 72;
const EMPTY_STANCE: StanceState = { optionId: "", color: "#FFFFFF", confidence: 0, undecided: true };

export class AgentSprite extends Phaser.GameObjects.Container {
  readonly agentId: string;
  readonly agentName: string;
  readonly look: Look;
  readonly tier: "voice" | "neighbor";
  readonly visitorOf?: { town: string; color: string };
  readonly ambient: boolean;
  /** The painted body. */
  readonly bodySprite: Phaser.GameObjects.Image;

  protected isPlayer = false;
  protected isMoving = false;
  currentDirection: Direction = "down";

  private readonly wardrobe: Wardrobe;
  private readonly actor: Actor;
  private readonly ground: Phaser.GameObjects.Image;
  private readonly halo?: Phaser.GameObjects.Image;
  private haloFade?: Phaser.GameObjects.Image;
  private sticker?: Phaser.GameObjects.Image;
  private mark?: Phaser.GameObjects.Image;
  private haloAlpha = 0.82;
  /** One bright texel along the lit edge, so nobody sinks into the night. */
  private rim?: Phaser.GameObjects.Image;
  private rimSide: -1 | 1 = 1;
  private frame: Frame = { pose: "idle", index: 0, view: "down", flip: false };
  /** A foot came down this tick, for whoever is listening. */
  footfall = false;

  private readonly partnerWardrobe?: Wardrobe;
  private readonly partnerBody?: Phaser.GameObjects.Image;
  private readonly partnerGround?: Phaser.GameObjects.Image;
  private readonly partnerActor?: Actor;
  private partnerFrame: Frame = { pose: "idle", index: 0, view: "down", flip: false };
  /** World position of the partner, who has their own two feet. */
  private mate = { x: 0, y: 0 };
  private trail: Pt[] = [];

  private pathResolver: PathResolver | null = null;
  private walk: Walk | null = null;
  private walkDone?: () => void;
  private walkGoal: Pt | null = null;
  private walkOpts?: MoveOptions;
  private pendingActivity: AgentActivity | null = null;
  /** The line being said, and what the hands do through it. */
  private saying: { line: string; phrases: Phrase[] } | null = null;
  private eased = 1;
  /** How far was left when they last walked round somebody. */
  private avoided = Infinity;
  /** Room given to someone passing: drawn off the planned line, not walked. */
  private berth = { x: 0, y: 0 };
  private berthGoal = { x: 0, y: 0 };
  private slide: { x: number; y: number; left: number } | null = null;
  private readonly stride: number;

  private activity: AgentActivity = "idle";
  /** The pose this place invites (a bench, a paper on the porch). */
  private manner: Stance = "idle";
  /** Texels the body is lifted onto a seat while its feet spot stays legal. */
  private seatLift = 0;
  private stance: StanceState;
  private ballot: string | null = null;
  private mood: EmotionalResponse | null = null;
  private indoors = false;
  private hovered = false;
  private lastSpokeAt = -Infinity;
  private murmurFor = 0;
  private readonly board: SpeechBoard;
  private highlighted = false;

  constructor(scene: Phaser.Scene, x: number, y: number, cfg: AgentConfig) {
    super(scene, x, y);
    this.agentId = cfg.id;
    this.agentName = cfg.name;
    this.ambient = Boolean(cfg.ambient);
    this.tier = cfg.tier ?? "voice";
    this.visitorOf = cfg.visitorOf;
    this.look = cfg.look ?? deriveLook(cfg.id);
    this.stance = { ...(cfg.stance ?? EMPTY_STANCE) };
    const cast = CastTextures.of(scene);
    this.wardrobe = cast.of(this.look);
    this.board = SpeechBoard.of(scene);
    this.actor = new Actor(cfg.id, this.look.elder);
    const own = 0.93 + (fnv1a(`stride|${cfg.id}`) % 15) / 100;
    this.stride = WALK_SPEED * own * (this.look.elder ? 0.64 : 1) * (this.look.height === "tall" ? 1.05 : 1);

    this.ground = this.picture(contactShadow(scene), x, y).setDepth(SHADOW_DEPTH);
    if (!this.ambient) this.halo = this.picture(haloFrame(scene, null, 1), x, y).setDepth(HALO_DEPTH);
    this.bodySprite = this.figure(this.wardrobe);
    if (cfg.partner) {
      this.partnerWardrobe = cast.of(cfg.partner);
      this.partnerActor = new Actor(`${cfg.id}+`, cfg.partner.elder);
      this.partnerGround = this.picture(contactShadow(scene), x, y).setDepth(SHADOW_DEPTH);
      this.partnerBody = this.figure(this.partnerWardrobe);
      this.mate = { x: x + BESIDE, y: y + 1 };
    }
    this.add([...(this.partnerBody ? [this.partnerBody] : []), this.bodySprite]);
    if (this.ambient) this.bodySprite.setAlpha(0.94);
    this.paintHalo();

    // The hit area is the person: crown to just past the soles. Phaser adds
    // the display origin before testing, so the rectangle is offset by it.
    this.setSize(24, 40);
    if (!this.ambient) {
      this.setInteractive({
        hitArea: new Phaser.Geom.Rectangle(0, -BODY_H - 4 + 20, 24, BODY_H + 11),
        hitAreaCallback: Phaser.Geom.Rectangle.Contains,
        cursor: "pointer",
      });
      this.on("pointerover", () => { this.hovered = true; this.paintHalo(); });
      this.on("pointerout", () => { this.hovered = false; this.paintHalo(); });
      this.on("pointerup", (p: Phaser.Input.Pointer) => {
        // Phaser also hears presses on whatever lies over the picture, and a
        // drag may begin or end on someone. Neither is a tap on them.
        const { canvas } = scene.game;
        if (this.isPlayer || p.downElement !== canvas || p.upElement !== canvas || p.getDistance() > TAP_SLOP * RENDER_DPR) return;
        scene.events.emit("agent-clicked", this.agentId);
      });
    }
    scene.add.existing(this);
    this.show();
    this.syncDepth();
  }

  private picture(frame: Phaser.Textures.Frame, x: number, y: number): Phaser.GameObjects.Image {
    return this.scene.add.image(x, y, frame.texture.key, frame.name);
  }

  private figure(wardrobe: Wardrobe): Phaser.GameObjects.Image {
    return this.picture(wardrobe.frame("down", "idle", 0), 0, 0).setOrigin(0.5, FEET_Y / CELL_H);
  }

  /* ── Every frame ──────────────────────────────────────────── */

  /** Advance the body by `ms`. The scene calls this for everyone it runs. */
  tick(ms: number, now: number): void {
    if (!this.active) return;
    // Behind a closed door there is nobody to draw.
    if (this.indoors && !this.isMoving && !this.visible) return;
    const still = reducedMotion();
    this.actor.still = still;
    const before = { x: this.x, y: this.y };
    this.drive(ms);
    if (this.walk) this.advanceWalk(ms);
    else if (this.slide) this.advanceSlide(ms);
    // A stranger who has arrived at the edge of town is gone.
    if (!this.active) return;
    const covered = Math.hypot(this.x - before.x, this.y - before.y);
    this.easeBerth(ms, still);
    this.play(ms, covered, now);
    if (this.partnerActor) this.advancePartner(ms, still);
    if (covered > 0 || this.partnerBody || this.berth.y !== 0) this.syncDepth();
  }

  /** Steering by hand: the player's body overrides this. */
  protected drive(_ms: number): void {}

  /** Lean out of someone's way by up to a shoulder's width. The route itself
   *  is untouched, so nobody is ever drawn off the pavement for long. */
  giveWay(x: number, y: number): void { this.berthGoal = { x, y }; }

  private easeBerth(ms: number, still: boolean): void {
    const g = this.isMoving && !still ? this.berthGoal : { x: 0, y: 0 };
    const k = still ? 1 : 1 - Math.exp(-ms / 170);
    this.berth.x += (g.x - this.berth.x) * k;
    this.berth.y += (g.y - this.berth.y) * k;
    if (Math.abs(this.berth.x) + Math.abs(this.berth.y) < 0.05) this.berth = { x: 0, y: 0 };
  }

  /** Choose and show the frame, having covered `ground` px this tick. */
  protected play(ms: number, ground: number, now: number): void {
    const cue = this.board.of(this.agentId);
    if (this.murmurFor > 0) this.murmurFor -= ms;
    const said = cue && cue.kind !== "thought" ? SpeechBoard.progress(cue, now) : null;
    const talking = this.murmurFor > 0 || (said !== null && said.spoken < 1);
    if (cue && said && talking) {
      const line = cue.pages[said.page];
      if (this.saying?.line !== line) this.saying = { line, phrases: gesticulate(line, this.agentId) };
      this.actor.hands = handsAt(this.saying.phrases, said.spoken);
    } else this.actor.hands = null;
    if (talking !== this.actor.isSpeaking()) this.actor.speak(talking);
    if (cue) this.lastSpokeAt = now;
    this.actor.facing = this.currentDirection;
    const { index } = this.frame;
    this.frame = this.actor.step(ms, ground, this.isWalking() && (ground > 0 || !this.isHeld()));
    // Two steps to a stride, whichever frames of it a slow device can show.
    const foot = (i: number) => Math.floor(i / (WALK_FRAMES / 2));
    this.footfall = this.frame.pose === "walk" && foot(this.frame.index) !== foot(index);
    this.show();
  }

  private show(): void {
    const f = this.frame;
    const frame = this.wardrobe.frame(f.view, f.pose, f.index);
    if (this.bodySprite.frame !== frame) this.bodySprite.setFrame(frame, false, false);
    if (this.bodySprite.flipX !== f.flip) this.bodySprite.setFlipX(f.flip);
    const lift = this.isMoving ? 0 : this.seatLift;
    const bx = this.berth.x;
    const by = this.berth.y;
    this.bodySprite.setPosition(bx, by - lift);
    if (this.rim?.visible) {
      if (this.rim.frame !== frame) this.rim.setFrame(frame, false, false);
      this.rim.setFlipX(f.flip).setPosition(bx + this.rimSide, by - lift - 1);
    }
    this.sticker?.setPosition(bx + this.stickerX(), by - lift - 13).setVisible(f.view !== "up");
    this.mark?.setPosition(bx + 7, by - lift - BODY_H - 5);
    if (this.partnerBody && this.partnerWardrobe) {
      const p = this.partnerFrame;
      const mate = this.partnerWardrobe.frame(p.view, p.pose, p.index);
      if (this.partnerBody.frame !== mate) this.partnerBody.setFrame(mate, false, false);
      this.partnerBody.setFlipX(p.flip);
    }
    this.layOnGround(bx, by, lift);
  }

  /** The ring and the contact shadow live on the ground, not on the body. */
  private layOnGround(bx: number, by: number, lift: number): void {
    const alpha = this.alpha;
    const on = this.visible && alpha > 0;
    this.ground.setPosition(this.x + bx, this.y + by - lift * 0.4).setVisible(on).setAlpha(alpha);
    this.halo?.setPosition(this.x + bx, this.y + by).setVisible(on).setAlpha(this.haloAlpha * alpha);
    this.partnerGround?.setPosition(Math.round(this.mate.x), Math.round(this.mate.y)).setVisible(on).setAlpha(alpha);
  }

  private stickerX(): number {
    if (this.frame.view === "side") return this.frame.flip ? -1 : 1;
    return 3;
  }

  /** The light where this body stands: a tint, and an edge after dark. */
  setLight(tint: number, rim: { color: number; alpha: number; side: -1 | 1 } | null): void {
    if (this.bodySprite.tintTopLeft !== tint) {
      this.bodySprite.setTint(tint);
      this.partnerBody?.setTint(tint);
    }
    if (!rim) {
      this.rim?.setVisible(false);
      return;
    }
    if (!this.rim) {
      this.rim = this.picture(this.bodySprite.frame, 0, 0).setOrigin(0.5, FEET_Y / CELL_H);
      this.addAt(this.rim, this.getIndex(this.bodySprite));
    }
    this.rimSide = rim.side;
    this.rim.setVisible(true).setTintFill(rim.color).setAlpha(rim.alpha);
  }

  /** What the body is showing, for the sun's shadow of it. */
  silhouettes(): Array<{ image: Phaser.GameObjects.Image; x: number; y: number }> {
    const out = [{ image: this.bodySprite, x: this.x + this.bodySprite.x, y: this.y + this.bodySprite.y }];
    if (this.partnerBody) out.push({ image: this.partnerBody, x: this.mate.x, y: this.mate.y });
    return out;
  }

  /** Keep depth sorted by the feet; the one further south draws in front. */
  syncDepth(): void {
    this.setDepth(100 + this.y + this.berth.y);
  }

  /* ── Walking ──────────────────────────────────────────────── */

  setPathResolver(resolver: PathResolver | null): void { this.pathResolver = resolver; }

  isWalking(): boolean { return this.isMoving; }
  /** In-flight walk target: others treat it as occupied ground. */
  getReservedTarget(): Pt | null { return this.walkGoal; }
  getWalkVector(): Pt | null { return this.walk?.heading ?? null; }
  /** How fast they are going, how fast they would like to, and how far is left. */
  getPace(): { now: number; wanted: number; left: number } {
    return { now: this.walk?.currentSpeed ?? 0, wanted: this.walk?.pace ?? 0, left: this.walk?.remaining ?? 0 };
  }

  /**
   * Walk to (tx, ty) along the pavement and call `onComplete` on arrival.
   * With no route the resident stays where they are and the callback still
   * fires, so a schedule never stalls on an unreachable door.
   */
  moveToPosition(tx: number, ty: number, onComplete?: () => void, opts?: MoveOptions): void {
    if (Math.hypot(tx - this.x, ty - this.y) < 5) {
      if (opts?.arriveFacing) this.face(opts.arriveFacing);
      onComplete?.();
      return;
    }
    let path: Pt[] | null = [{ x: tx, y: ty }];
    if (this.pathResolver) {
      try {
        path = this.pathResolver({ x: this.x, y: this.y }, { x: tx, y: ty });
      } catch {
        path = null;
      }
    }
    if (!path || path.length === 0) {
      onComplete?.();
      return;
    }
    this.walkPath(path, onComplete, opts);
  }

  walkPath(path: Pt[], onComplete?: () => void, opts?: MoveOptions): void {
    if (path.length === 0) {
      onComplete?.();
      return;
    }
    const carried = this.walk?.currentSpeed ?? 0;
    this.stopWalk(false);
    this.slide = null;
    this.leaveSeat();
    if (this.indoors) this.setIndoors(false);
    let length = 0;
    let px = this.x;
    let py = this.y;
    for (const p of path) { length += Math.hypot(p.x - px, p.y - py); px = p.x; py = p.y; }
    const pace = paceFor(length, opts?.speed ?? this.stride, opts?.within);
    this.avoided = Infinity;
    this.berthGoal = { x: 0, y: 0 };
    this.walk = new Walk({ x: this.x, y: this.y }, path, pace, { facing: this.currentDirection, speed: carried });
    this.walkGoal = this.walk.goal;
    this.walkDone = onComplete;
    this.walkOpts = opts;
    this.isMoving = true;
    this.activity = "walking";
    this.currentDirection = this.walk.facing;
    if (this.walk.done) this.arrive();
  }

  private advanceWalk(ms: number): void {
    const walk = this.walk as Walk;
    // Nobody stops dead: they slow, wait, and are off again.
    walk.limit = this.eased;
    walk.step(ms);
    const at = walk.position;
    this.setPosition(at.x, at.y);
    this.currentDirection = walk.facing;
    if (walk.done) this.arrive();
  }

  private arrive(): void {
    const done = this.walkDone;
    const facing = this.walkOpts?.arriveFacing ?? this.currentDirection;
    const pending = this.pendingActivity;
    this.pendingActivity = null;
    this.stopWalk(false);
    this.currentDirection = facing;
    this.activity = "idle";
    this.settle();
    if (pending && pending !== "walking" && pending !== "idle") this.setActivity(pending);
    done?.();
  }

  /** Halt at once. No arrival callback fires. */
  protected stopWalk(idle = true): void {
    const was = this.isMoving;
    this.walk = null;
    this.walkGoal = null;
    this.walkDone = undefined;
    this.walkOpts = undefined;
    this.eased = 1;
    this.isMoving = false;
    if (idle && was) {
      this.activity = "idle";
      this.settle();
    }
  }

  /** Be here now: outdoors, on their feet, going nowhere. */
  stopAt(x: number, y: number): void {
    this.stopWalk(true);
    this.slide = null;
    this.leaveSeat();
    this.setIndoors(false, { silent: true });
    this.setPosition(x, y);
    this.syncDepth();
  }

  /** Take it easier for now, at this share of their own pace. At none of it
   *  they stop to let somebody past. */
  easeOff(share: number): void { this.eased = share; }
  isHeld(): boolean { return this.isMoving && this.eased === 0; }

  /** Already most of the way there: only the last `px` are left to walk. */
  nearlyThere(px: number): void {
    const { walk } = this;
    if (!walk) return;
    while (!walk.done && walk.remaining > px) walk.step(50);
    this.setPosition(walk.position.x, walk.position.y);
    this.currentDirection = walk.facing;
    this.mate = { x: this.x + BESIDE, y: this.y + 1 };
    this.trail = [];
    this.syncDepth();
  }

  /**
   * Re-route around bodies standing in the way. Only once in a while: someone
   * who finds the other way blocked too squeezes past politely instead of
   * pacing between two dead ends. And only by a few steps: nobody walks round
   * the block to get past a neighbor.
   */
  detour(avoid: Array<{ x: number; y: number; r: number }>): boolean {
    if (!this.isMoving || !this.walkGoal || !this.pathResolver || avoid.length === 0 || this.hasDetoured()) return false;
    this.avoided = this.walk?.remaining ?? 0;
    let path: Pt[] | null = null;
    try {
      // Leaving the pavement is worse than brushing past.
      path = this.pathResolver({ x: this.x, y: this.y }, this.walkGoal, { avoid, noRoad: true });
    } catch {
      path = null;
    }
    if (!path || path.length === 0) return false;
    const length = path.reduce((sum, p, i) => sum + Math.hypot(p.x - (path[i - 1] ?? this).x, p.y - (path[i - 1] ?? this).y), 0);
    if (length > (this.walk?.remaining ?? 0) + DETOUR) return false;
    const { walkDone: done, walkOpts: opts, pendingActivity: pending } = this;
    this.walkPath(path, done, opts);
    this.pendingActivity = pending;
    this.avoided = length;
    return true;
  }
  /** Have they only just gone round somebody? */
  hasDetoured(): boolean { return (this.walk?.remaining ?? 0) > this.avoided - DETOUR; }

  /** A small sidestep to clear someone's space, never a teleport. */
  nudgeTo(x: number, y: number): void {
    if (this.isMoving) return;
    if (reducedMotion()) {
      this.setPosition(x, y);
      this.syncDepth();
      return;
    }
    this.slide = { x, y, left: 160 };
  }

  private advanceSlide(ms: number): void {
    const s = this.slide as { x: number; y: number; left: number };
    const t = Math.min(1, ms / Math.max(1, s.left));
    this.setPosition(this.x + (s.x - this.x) * t, this.y + (s.y - this.y) * t);
    s.left -= ms;
    if (s.left <= 0) this.slide = null;
  }

  face(dir: Direction): void {
    if (!this.isMoving) this.currentDirection = dir;
  }

  faceToward(x: number, y: number): void {
    if (this.isMoving) return;
    this.currentDirection = facingOf(x - this.x, y - this.y, this.currentDirection);
  }

  /* ── A couple walks as two people ─────────────────────────── */

  private advancePartner(ms: number, still: boolean): void {
    const actor = this.partnerActor as Actor;
    actor.still = still;
    let goal: Pt;
    if (this.isMoving) {
      // In the other's footsteps, wherever they lean to let somebody past.
      const here = { x: this.x + this.berth.x, y: this.y + this.berth.y };
      const last = this.trail[this.trail.length - 1];
      if (!last || Math.hypot(here.x - last.x, here.y - last.y) > 2) this.trail.push(here);
      let back = 0;
      let i = this.trail.length - 1;
      while (i > 0 && back < TRAIL) {
        back += Math.hypot(this.trail[i].x - this.trail[i - 1].x, this.trail[i].y - this.trail[i - 1].y);
        i--;
      }
      goal = this.trail[Math.max(0, i)] ?? this.mate;
      if (i > 24) this.trail.splice(0, i - 12);
    } else {
      this.trail = [];
      // Shoulder to shoulder, on whichever side they already are.
      const side = this.mate.x >= this.x ? 1 : -1;
      goal = { x: this.x + side * BESIDE, y: this.y + 1 };
    }
    const dx = goal.x - this.mate.x;
    const dy = goal.y - this.mate.y;
    const far = Math.hypot(dx, dy);
    const gap = Math.hypot(this.mate.x - this.x, this.mate.y - this.y);
    const step = far > 60 || still ? far : Math.min(far, this.stride * (gap > TRAIL * 1.6 ? 1.5 : 1.12) * (ms / 1000));
    const moving = far > 1.2 && step > 0;
    if (moving) {
      this.mate.x += (dx / far) * step;
      this.mate.y += (dy / far) * step;
      actor.facing = facingOf(dx, dy, actor.facing);
    } else {
      this.mate = { ...goal };
      actor.facing = this.currentDirection;
    }
    this.partnerFrame = actor.step(ms, moving ? step : 0, moving);
    const ox = this.mate.x - this.x;
    const oy = this.mate.y - this.y;
    this.partnerBody?.setPosition(Math.round(ox), Math.round(oy) + this.bodySprite.y);
    if (this.partnerBody) {
      const front = this.getIndex(this.partnerBody) > this.getIndex(this.bodySprite);
      if (oy > 0 !== front) this.swap(this.partnerBody, this.bodySprite);
    }
  }

  /** World position of the partner: ground the pair also occupies. */
  getCompanionPoint(): Pt | null {
    return this.partnerBody ? { ...this.mate } : null;
  }

  /* ── Indoors ──────────────────────────────────────────────── */

  isIndoors(): boolean { return this.indoors; }

  /** Step inside the building whose door this is, or back out. The container
   *  stays on the doorstep, so the map, the roster and the camera still know
   *  where the resident is. */
  setIndoors(on: boolean, opts: { silent?: boolean } = {}): void {
    if (this.ambient || this.isPlayer) return;
    // Silently means now, whatever fade is under way.
    if (this.indoors === on && !opts.silent) return;
    this.indoors = on;
    this.scene.tweens.killTweensOf(this);
    if (on) this.clearSpeechBubbles();
    if (opts.silent || reducedMotion()) {
      this.setAlpha(1).setVisible(!on);
      return;
    }
    this.setVisible(true).setAlpha(on ? 1 : 0);
    this.scene.tweens.add({
      targets: this,
      alpha: on ? 0 : 1,
      duration: 220,
      ease: "Sine.easeInOut",
      onComplete: () => { if (this.active) this.setVisible(!this.indoors).setAlpha(1); },
    });
  }

  stepOut(onDone?: () => void): void {
    if (!this.indoors) {
      onDone?.();
      return;
    }
    this.setIndoors(false);
    if (onDone) this.scene.time.delayedCall(reducedMotion() ? 0 : 220, onDone);
  }

  /* ── Manner: how someone carries themselves here ──────────── */

  /** A seat stays where it is when somebody gets up from it. */
  private leaveSeat(): void { if (this.manner === "sit") this.setManner("idle"); }

  /** The pose a place invites. `lift` raises the body onto a seat. */
  setManner(manner: Stance, lift = 0): void {
    this.manner = manner;
    this.seatLift = lift;
    if (!this.isMoving) this.settle();
  }
  getManner(): Stance { return this.manner; }

  private settle(): void {
    if (this.activity === "talking") {
      // Nobody reads the paper at someone. A seated talker stays seated.
      this.actor.setStance(this.manner === "sit" ? "sit" : "idle");
      return;
    }
    this.actor.setStance(this.activity === "praying" ? "pray" : this.manner);
  }

  /** Posture while listening or standing one's ground (staging owns this). */
  hold(stance: Stance): void { this.actor.setStance(stance); }
  releaseHold(): void { this.settle(); }

  setActivity(activity: AgentActivity, force = false): void {
    if (!force && activity === this.activity) return;
    // A walk finishes first; the pose is taken up on arrival.
    if (activity !== "walking" && this.isMoving && !force) {
      this.pendingActivity = activity;
      return;
    }
    if (activity !== "walking" && this.isMoving) this.stopWalk(false);
    this.pendingActivity = null;
    this.activity = activity;
    this.settle();
    if (activity === "celebrating") this.actor.gesture("cheer");
    else if (activity === "voting") this.actor.gesture("vote");
    else if (activity === "thinking") this.actor.gesture("think");
  }
  getActivity(): AgentActivity { return this.activity; }

  /** A gesture from the event feed, or staged by the choreographer. */
  playGesture(kind: GestureKind | Gesture): void {
    if (kind === "none" || this.isMoving) return;
    this.actor.gesture(kind in GESTURE ? GESTURE[kind as Exclude<GestureKind, "none">] : (kind as Gesture));
  }

  /** Take a headline the way the simulation says this resident took it. */
  react(kind: EmotionalResponse, impact?: VoteImpact): void {
    this.mood = kind;
    if (this.ambient) return;
    const r = REACTION[kind] ?? REACTION.indifferent;
    this.actor.gesture(r.gesture);
    if (r.mark) this.showMark(r.mark);
    if (impact && impact !== "no_effect") this.pulseHalo(impact === "weakens_current" ? 0.45 : 1);
  }
  getMood(): EmotionalResponse | null { return this.mood; }

  showEmote(type: Mark | "reflecting" | "opinion_changed"): void {
    if (this.ambient) return;
    if (type === "reflecting") this.actor.gesture("think");
    else if (type === "opinion_changed") this.pulseHalo(1);
    else this.showMark(type);
  }

  /** One small inked mark over the head, carried with the body. */
  private showMark(kind: Mark): void {
    if (reducedMotion() || this.indoors) return;
    this.mark?.destroy();
    const mark = this.picture(markFrame(this.scene, kind), 7, -BODY_H - 2).setAlpha(0);
    this.mark = mark;
    this.add(mark);
    const gone = () => { mark.destroy(); if (this.mark === mark) this.mark = undefined; };
    this.scene.tweens.add({ targets: mark, alpha: 1, duration: 160 });
    this.scene.tweens.add({ targets: mark, alpha: 0, delay: 1300, duration: 320, onComplete: gone });
  }

  /** World y just over the hair. */
  crownY(): number {
    return this.y + this.bodySprite.y - BODY_H - (this.look.height === "tall" ? 2 : 0) - 2;
  }

  /* ── Speech ───────────────────────────────────────────────── */

  /** Say something. Pages are complete sentences; see people/speech. */
  say(pages: string[], opts: { kind?: SpeechKind; tone?: BubbleSentiment; holdMs?: number; gloss?: string[] } = {}): SpeechCue | null {
    return this.board.say(this.agentId, pages, stageNow(this.scene), opts);
  }

  showSpeechBubble(text: string, duration?: number, tone: BubbleSentiment = "neutral", staged = false): void {
    this.say([text], { kind: staged ? "line" : "remark", tone, holdMs: duration });
  }
  /** Talk without words: hands and mouth, nothing to read. */
  murmur(ms: number): void { this.murmurFor = ms; }
  getSpeechBubbleCount(): number { return this.board.of(this.agentId) ? 1 : 0; }
  clearSpeechBubbles(): void { this.board.clear(this.agentId); }
  getLastSpeechAt(): number { return this.lastSpokeAt; }

  /* ── Stance and ballot ────────────────────────────────────── */

  /** Wear a new stance, with the beat the change deserves. */
  setStance(next: StanceState, mode: StanceChange = "silent"): void {
    const before = this.halo?.frame;
    this.stance = { ...next };
    this.paintHalo();
    if (!this.halo || mode === "silent" || reducedMotion()) return;
    if (before && before !== this.halo.frame && mode !== "tick") this.crossfadeHalo(before);
    this.pulseHalo(1);
    if (mode === "flip") this.actor.gesture("think");
  }
  getStance(): StanceState { return { ...this.stance }; }
  getStanceTier(): StanceTier { return stanceTier(this.stance); }
  getOpinionColor(): string { return this.stance.color; }

  private paintHalo(): void {
    if (!this.halo) return;
    const color = this.stance.undecided ? null : this.stance.color;
    this.halo.setFrame(haloFrame(this.scene, color, haloStep(this.stance.confidence)), false, false);
    this.haloAlpha = this.hovered || this.highlighted ? 1 : this.tier === "neighbor" ? 0.6 : 0.82;
    this.halo.setAlpha(this.haloAlpha * this.alpha);
  }

  /** The old colour lingers a moment under the new one. */
  private crossfadeHalo(from: Phaser.Textures.Frame): void {
    this.haloFade?.destroy();
    const old = this.picture(from, this.x, this.y).setDepth(HALO_DEPTH - 0.1).setAlpha(0.9);
    this.haloFade = old;
    const to = this.haloAlpha;
    const state = { t: 0 };
    this.scene.tweens.add({
      targets: state, t: 1, duration: 1000, ease: "Sine.easeInOut",
      onUpdate: () => { this.haloAlpha = to * state.t; old.setPosition(this.x, this.y).setAlpha(0.9 * (1 - state.t)); },
      onComplete: () => { this.haloAlpha = to; old.destroy(); if (this.haloFade === old) this.haloFade = undefined; },
    });
  }

  /** One ring widening from the feet, like something dropped in still water. */
  private pulseHalo(strength: number): void {
    if (!this.halo || reducedMotion() || this.indoors) return;
    const color = this.stance.undecided ? null : this.stance.color;
    const ring = this.picture(haloFrame(this.scene, color, HALO_STEPS), this.x, this.y).setDepth(HALO_DEPTH - 0.05).setAlpha(0.8 * strength);
    this.scene.tweens.add({
      targets: ring, scaleX: 2.3, scaleY: 2.3, alpha: 0, duration: 950, ease: "Cubic.easeOut",
      onComplete: () => ring.destroy(),
    });
  }

  isDecided(): boolean { return this.ballot !== null; }

  /** A ballot was cast: a small paper sticker on the coat. */
  setDecided(optionId: string | null, mode: "silent" | "stamp" = "silent"): void {
    if (optionId === null) {
      this.ballot = null;
      this.sticker?.destroy();
      this.sticker = undefined;
      return;
    }
    const first = this.ballot === null;
    this.ballot = optionId;
    if (this.ambient) return;
    const frame = votedSticker(this.scene, this.stance.undecided ? "#8a7a64" : this.stance.color);
    if (this.sticker) this.sticker.setFrame(frame, false, false);
    else {
      this.sticker = this.picture(frame, 3, -13);
      this.add(this.sticker);
    }
    if (mode !== "stamp" || !first || reducedMotion()) return;
    this.sticker.setScale(2.4).setAlpha(0);
    this.scene.tweens.add({ targets: this.sticker, scaleX: 1, scaleY: 1, alpha: 1, duration: 260, ease: "Back.easeOut" });
    this.actor.gesture("nod");
  }

  /* ── Replay, selection, the player's reach ────────────────── */

  /**
   * Snap to an authoritative snapshot. Seeking is navigation through recorded
   * state, so nothing is replayed: no speech, no flourish, no walk.
   */
  syncReplayState(
    x: number, y: number, stance: StanceState, activity: AgentActivity,
    extras?: { decided?: boolean; indoors?: boolean },
  ): void {
    this.stopWalk(false);
    this.slide = null;
    this.pendingActivity = null;
    this.scene.tweens.killTweensOf(this);
    this.clearSpeechBubbles();
    this.actor.reset();
    this.murmurFor = 0;
    this.mood = null;
    this.mark?.destroy();
    this.mark = undefined;
    this.setPosition(x, y);
    this.mate = { x: x + BESIDE, y: y + 1 };
    this.trail = [];
    this.setStance(stance, "silent");
    this.setDecided(extras?.decided ? stance.optionId : null, "silent");
    this.setActivity(activity === "celebrating" || activity === "voting" ? "idle" : activity, true);
    this.setIndoors(Boolean(extras?.indoors), { silent: true });
    this.syncDepth();
    this.frame = this.actor.step(0, 0, false);
    this.show();
  }

  isHovered(): boolean { return this.hovered; }
  isNeighbor(): boolean { return this.tier === "neighbor"; }

  /** Within the player's reach, or picked out by the interface. */
  setProximityHighlight(on: boolean): void {
    if (this.highlighted === on) return;
    this.highlighted = on;
    this.paintHalo();
    if (on) this.pulseHalo(0.7);
  }

  /** Turn to whoever is greeting them, taking a step closer if far. */
  respondToInteractRequest(px: number, py: number): void {
    const dx = px - this.x;
    const dy = py - this.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 30 || this.manner === "sit") {
      this.faceToward(px, py);
      this.actor.gesture("wave");
      return;
    }
    const step = Math.min(18, dist - 26);
    this.moveToPosition(this.x + (dx / dist) * step, this.y + (dy / dist) * step, () => {
      this.faceToward(px, py);
      this.actor.gesture("wave");
    });
  }

  getOverlayInfo(): { id: string; name: string; x: number; y: number; visible: boolean } {
    return { id: this.agentId, name: this.agentName, x: this.x, y: this.crownY(), visible: this.visible && this.alpha > 0 };
  }

  /** Lift something light out of a resident and over to somewhere else. */
  fxOrigin(): Pt { return { x: this.x, y: this.y + this.bodySprite.y - BODY_H * 0.55 }; }
  override destroy(fromScene?: boolean): void {
    this.scene?.tweens?.killTweensOf(this);
    this.board.clear(this.agentId);
    this.walk = null;
    this.walkDone = undefined;
    for (const o of [this.ground, this.halo, this.haloFade, this.partnerGround]) o?.destroy();
    super.destroy(fromScene);
  }
}
