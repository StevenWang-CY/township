/**
 * CivicLayer — the election as the town itself shows it.
 *
 * The simulation's phases leave marks on the world: yard signs on lawns
 * take a resident's colour once opinions are public, the civic banners
 * drift toward the town's leader, the notice board pins each headline as
 * it lands, the polling place opens for the decide phase (VOTE sign,
 * ballot box, a roped lane, a warm light after dusk), and results hang
 * bunting in the winner's colour and light the park brazier in the evening.
 * Words and numbers belong to the interface, in real type; the world only
 * ever shows things.
 *
 * Everything is derived from one `CivicEnv` value through a single
 * idempotent `apply(env, residents, { animate })`: a replay seek passes
 * `animate: false` and lands on the identical final state with no
 * transient effects, while paced playback gets the stepped flips, drops
 * and pops. All props are registry stamps from the tile kit
 * (`stampDefs.json`) or canvas pixel textures — no vector shapes.
 */
import Phaser from "phaser";
import { ensureSingleTexture, ensureStampTexture, propDepth, type MapAnchor } from "./SceneAmbience";
import { reducedMotion } from "../lib/motion";
import type { PartOfDay } from "./WorldClock";
import type { Direction } from "./AgentSprite";
import type { Pt } from "./NavGrid";
import type { TownLight } from "./town/TownLight";
import type { Light } from "./town/LightMap";
import { canvasTexture } from "./canvasTexture";

/** The ballot box, from the foot of the polling place's door. */
const BOX = { x: 16, y: 8 };
/** From its middle to a voter's: an arm's length, short of the elbow. */
const REACH = 11;

export type ElectionPhase = "seed" | "converse" | "news" | "opinion" | "decide" | "results";

export interface CivicEnv {
  phase: ElectionPhase;
  round: number;
  totalRounds: number;
  /** Opinions are public: signs and banners may take colour. */
  opinionRevealed: boolean;
  /** There is a box to put a ballot in. */
  pollsOpen: boolean;
  /** Every headline so far, oldest first. */
  headlines: string[];
  /** This town's stance counts by option id (no undecided). */
  tally: Record<string, number>;
  /** Leading option id, or null on a tie / no stances. */
  leader: string | null;
  /** Final result once the run ended (winner null on a tie). */
  result: { winner: string | null; tally: Record<string, number> } | null;
  /** Short option labels for the tally board. */
  labels: Record<string, string>;
}

export interface CivicResident {
  id: string;
  /** Landmark name the resident calls home ("" when unknown). */
  home: string;
  optionId: string;
  color: string;
  undecided: boolean;
}

export interface CivicHost {
  scene: Phaser.Scene;
  optionColor(id: string): string;
  landmarkEntrance(name: string): Pt | undefined;
  nearestWalkable(p: Pt): Pt;
  /** Something in the way of walkers from now on, until it is taken away. */
  putDown(rect: { x: number; y: number; w: number; h: number }): () => void;
  /** Everything here stands in the town's own light. */
  light: TownLight;
}

export interface CivicSnapshot {
  phase: ElectionPhase | null;
  signsTinted: number;
  signs: number;
  banner: string | null;
  headlines: number;
  pollingOpen: boolean;
  bunting: string | null;
  tallyRows: number;
  brazierLit: boolean;
}

const CREAM = 0xf3e9d3;
const DARK_PARTS: ReadonlySet<PartOfDay> = new Set<PartOfDay>(["dusk", "night", "dawn"]);
const MAX_SHEETS = 3;

function hexToInt(color: string): number {
  return Phaser.Display.Color.HexStringToColor(color).color;
}

function intToHex(color: number): string {
  return `#${color.toString(16).padStart(6, "0")}`;
}

/** Pinned paper sheet: cream, two ink lines, a red pin, a shaded edge. */
function ensureSheetTexture(scene: Phaser.Scene): string {
  const key = "px-sheet";
  if (scene.textures.exists(key)) return key;
  const canvas = canvasTexture(scene, key, 6, 7);
  if (!canvas) return key;
  const ctx = canvas.context;
  ctx.fillStyle = "#f4ead6";
  ctx.fillRect(0, 0, 6, 7);
  ctx.fillStyle = "#c9bfa8";
  ctx.fillRect(5, 0, 1, 7);
  ctx.fillRect(0, 6, 6, 1);
  ctx.fillStyle = "#6b5a44";
  ctx.fillRect(1, 2, 4, 1);
  ctx.fillRect(1, 4, 3, 1);
  ctx.fillStyle = "#c0392b";
  ctx.fillRect(2, 0, 2, 1);
  canvas.refresh();
  return key;
}

interface Sign {
  anchor: MapAnchor;
  post: Phaser.GameObjects.Image;
  board: Phaser.GameObjects.Image;
  color: number | null;
  flipping?: Phaser.Tweens.Tween;
}

interface Banner {
  img: Phaser.GameObjects.Image;
  color: number;
  lerp?: Phaser.Tweens.Tween;
}

export class CivicLayer {
  private readonly scene: Phaser.Scene;
  private signs: Sign[] = [];
  private banners: Banner[] = [];
  private board?: { anchor: MapAnchor; sheets: Phaser.GameObjects.Image[] };
  private headlines: string[] = [];
  private pollAnchor?: MapAnchor;
  private pollObjects: Phaser.GameObjects.GameObject[] = [];
  /** Gives the ground under the ballot box back to whoever walks there. */
  private clearBox?: () => void;
  private pollLight?: Light;
  private pollingOpen = false;
  private buntingAnchor?: MapAnchor;
  private bunting: Phaser.GameObjects.Image[] = [];
  private buntingColor: number | null = null;
  private tallyRows = 0;
  private brazierAnchor?: MapAnchor;
  private ropeAnchor?: MapAnchor;
  private fire?: Phaser.GameObjects.Sprite;
  private fireLight?: Light;
  private brazierLit = false;
  private part: PartOfDay = "morning";
  private env: CivicEnv | null = null;
  private seatCache = new Map<string, number>();
  /** Lamp posts near the polling door decide which side the VOTE sign takes. */
  private lamps: MapAnchor[] = [];

  constructor(private readonly host: CivicHost, anchors: MapAnchor[]) {
    this.scene = host.scene;
    const seen = new Set<string>();
    for (const a of anchors) {
      switch (a.kind) {
        case "yardsign": {
          // The generator may seat two signs on one lawn cell; one is enough.
          const k = `${Math.round(a.x)}:${Math.round(a.y)}`;
          if (seen.has(k)) break;
          seen.add(k);
          const postKey = ensureSingleTexture(this.scene, "yard_post");
          const boardKey = ensureSingleTexture(this.scene, "yard_board");
          if (!postKey || !boardKey) break;
          const post = this.scene.add.image(a.x, a.y, postKey).setOrigin(0.5, 1).setDepth(propDepth(a.y));
          const board = this.scene.add.image(a.x, a.y - 16, boardKey).setOrigin(0.5, 1).setDepth(propDepth(a.y) + 0.5);
          this.host.light.stand(post, a.x, a.y);
          this.host.light.stand(board, a.x, a.y, false);
          this.signs.push({ anchor: a, post, board, color: null });
          break;
        }
        case "banner": {
          const key = ensureStampTexture(this.scene, "banner_plain");
          if (!key) break;
          const img = this.scene.add.image(a.x, a.y, key).setOrigin(0.5, 1).setDepth(propDepth(a.y));
          this.host.light.stand(img, a.x, a.y, false);
          this.host.light.paint(img, CREAM);
          this.banners.push({ img, color: CREAM });
          break;
        }
        case "noticeboard":
          this.board = this.board ?? { anchor: a, sheets: [] };
          break;
        case "pollplace":
          this.pollAnchor = this.pollAnchor ?? a;
          break;
        case "bunting":
          this.buntingAnchor = this.buntingAnchor ?? a;
          break;
        case "pollrope":
          this.ropeAnchor = a;
          break;
        case "brazier":
          this.brazierAnchor = this.brazierAnchor ?? a;
          break;
        case "lamp":
          this.lamps.push(a);
          break;
      }
    }
    // Stable order for seat assignment: left to right, top to bottom.
    this.signs.sort((p, q) => p.anchor.x - q.anchor.x || p.anchor.y - q.anchor.y);
  }

  /* ── Public API ─────────────────────────────────────────────────────── */

  apply(env: CivicEnv, residents: CivicResident[], opts: { animate: boolean }) {
    const animate = opts.animate && !reducedMotion();
    this.env = env;

    // Yard signs: one seat per resident, a resident's colour once public.
    const seats = this.assignSeats(residents);
    this.signs.forEach((sign, i) => {
      const r = seats.get(i);
      const color = env.opinionRevealed && r && !r.undecided ? hexToInt(r.color) : null;
      this.setSignColor(sign, color, animate);
    });

    // Banners follow the leader; a tie (or nothing public yet) is cream.
    const bannerColor = env.opinionRevealed && env.leader ? hexToInt(this.host.optionColor(env.leader)) : CREAM;
    for (const b of this.banners) this.setBannerColor(b, bannerColor, animate);

    // Notice board: the last three headlines, newest on the right.
    this.setHeadlines(env.headlines.slice(-MAX_SHEETS), animate);

    // The polling place stays dressed for the results.
    this.setPollingOpen(env.pollsOpen, animate);

    // Results: bunting and the brazier.
    this.setResults(env.phase === "results" ? env : null, animate);
  }

  setPartOfDay(part: PartOfDay) {
    this.part = part;
    this.syncLights();
  }

  isPollingOpen(): boolean {
    return this.pollingOpen;
  }

  getPollingPlace(): { name: string; x: number; y: number } | null {
    const a = this.pollAnchor;
    return a ? { name: a.name ?? "", x: a.x, y: a.y } : null;
  }

  /** Where a voter stands to cast, and which way they face: beside the box, a
   *  shade behind it, so that the paper is seen to go in. From in front their
   *  own head would hide it. */
  getVotingPlace(): (Pt & { facing: Direction }) | null {
    const a = this.pollAnchor;
    if (!a) return null;
    for (const [side, facing] of [[1, "left"], [-1, "right"]] as const) {
      const p = { x: a.x + BOX.x + side * REACH, y: a.y + BOX.y - 2 };
      const at = this.host.nearestWalkable(p);
      if (Math.hypot(at.x - p.x, at.y - p.y) < 3) return { ...at, facing };
    }
    return { ...this.host.nearestWalkable({ x: a.x + BOX.x, y: a.y + BOX.y + 14 }), facing: "up" };
  }

  /** Queue slots south of the rope lane, nearest the box first. */
  getBallotQueueSlots(n: number): Pt[] {
    const a = this.pollAnchor;
    if (!a) return [];
    const out: Pt[] = [];
    for (let i = 0; i < n; i++) {
      out.push(this.host.nearestWalkable({ x: a.x - 8 - 28 * i, y: a.y + 46 }));
    }
    return out;
  }

  /** The door side with no lamp post in the way (left, else right, else far left). */
  private signSide(a: MapAnchor): number {
    const blocked = (dx: number) => this.lamps.some((l) => Math.abs(l.x - (a.x + dx)) < 18 && Math.abs(l.y - (a.y + 4)) < 26);
    if (!blocked(-16)) return -16;
    if (!blocked(38)) return 38;
    return -40;
  }

  snapshot(): CivicSnapshot {
    return {
      phase: this.env?.phase ?? null,
      signs: this.signs.length,
      signsTinted: this.signs.filter((s) => s.color !== null).length,
      banner: this.banners[0] ? intToHex(this.banners[0].color) : null,
      headlines: this.headlines.length,
      pollingOpen: this.pollingOpen,
      bunting: this.buntingColor === null ? null : intToHex(this.buntingColor),
      tallyRows: this.tallyRows,
      brazierLit: this.brazierLit,
    };
  }

  destroy() {
    for (const s of this.signs) { s.flipping?.stop(); s.post.destroy(); s.board.destroy(); }
    for (const b of this.banners) { b.lerp?.stop(); b.img.destroy(); }
    this.signs = [];
    this.banners = [];
    if (this.board) {
      for (const sheet of this.board.sheets) sheet.destroy();
      this.board.sheets = [];
    }
    this.clearPoll();
    this.clearResults();
  }

  /* ── Yard signs ─────────────────────────────────────────────────────── */

  /**
   * Deterministic seats: residents with a stance first (a lawn with a sign
   * to show beats a blank one when seats are scarce), then the undecided,
   * each sorted by id; every resident takes the first free sign on their
   * own home's lawn, then (second pass) the free sign nearest their home.
   * Signs may stay blank; nobody gets two.
   */
  private assignSeats(residents: CivicResident[]): Map<number, CivicResident> {
    const sorted = [...residents].sort((p, q) =>
      Number(p.undecided) - Number(q.undecided) || p.id.localeCompare(q.id));
    const key = sorted.map((r) => `${r.id}@${r.home}`).join("|") + `#${this.signs.length}`;
    const cached = this.seatCache.get(key);
    const out = new Map<number, CivicResident>();
    if (cached !== undefined) {
      // Same roster → same seats; refresh the resident records (stance moves).
      const order = this.seatOrder(sorted);
      order.forEach((idx, i) => { if (idx >= 0) out.set(idx, sorted[i]); });
      return out;
    }
    const order = this.seatOrder(sorted);
    order.forEach((idx, i) => { if (idx >= 0) out.set(idx, sorted[i]); });
    this.seatCache.set(key, 1);
    return out;
  }

  private seatOrder(sorted: CivicResident[]): number[] {
    const taken = new Set<number>();
    const result: number[] = sorted.map(() => -1);
    // Pass 1: own lawn.
    sorted.forEach((r, i) => {
      if (!r.home) return;
      const idx = this.signs.findIndex((s, j) => !taken.has(j) && (s.anchor.props?.home ?? "") === r.home);
      if (idx >= 0) { taken.add(idx); result[i] = idx; }
    });
    // Pass 2: nearest free sign to home (or the first free sign).
    sorted.forEach((r, i) => {
      if (result[i] >= 0) return;
      const home = r.home ? this.host.landmarkEntrance(r.home) : undefined;
      let best = -1;
      let bestD = Infinity;
      this.signs.forEach((s, j) => {
        if (taken.has(j)) return;
        const d = home ? Phaser.Math.Distance.Between(home.x, home.y, s.anchor.x, s.anchor.y) : j;
        if (d < bestD) { bestD = d; best = j; }
      });
      if (best >= 0) { taken.add(best); result[i] = best; }
    });
    return result;
  }

  private setSignColor(sign: Sign, color: number | null, animate: boolean) {
    if (sign.color === color && !sign.flipping) return;
    sign.flipping?.stop();
    sign.flipping = undefined;
    sign.color = color;
    const paint = () => this.host.light.paint(sign.board, color);
    if (!animate) {
      sign.board.setScale(1, 1);
      paint();
      return;
    }
    // A stepped flip: the board turns edge-on, repaints, and turns back.
    sign.flipping = this.scene.tweens.add({
      targets: sign.board,
      scaleX: { from: 1, to: 0.1 },
      duration: 160,
      ease: "Stepped",
      easeParams: [3],
      onComplete: () => {
        paint();
        sign.flipping = this.scene.tweens.add({
          targets: sign.board,
          scaleX: { from: 0.1, to: 1 },
          duration: 160,
          ease: "Stepped",
          easeParams: [3],
          onComplete: () => { sign.flipping = undefined; sign.board.setScale(1, 1); },
        });
      },
    });
  }

  /* ── Banners ────────────────────────────────────────────────────────── */

  private setBannerColor(b: Banner, color: number, animate: boolean) {
    if (b.color === color && !b.lerp) return;
    b.lerp?.stop();
    b.lerp = undefined;
    const from = Phaser.Display.Color.ValueToColor(b.color);
    const to = Phaser.Display.Color.ValueToColor(color);
    b.color = color;
    if (!animate) {
      this.host.light.paint(b.img, color);
      return;
    }
    // Four stepped shades between the old and the new colour.
    b.lerp = this.scene.tweens.addCounter({
      from: 0,
      to: 1,
      duration: 900,
      ease: "Stepped",
      easeParams: [4],
      onUpdate: (tw) => {
        const t = tw.getValue() ?? 0;
        const c = Phaser.Display.Color.Interpolate.ColorWithColor(from, to, 100, Math.round(t * 100));
        this.host.light.paint(b.img, Phaser.Display.Color.GetColor(c.r, c.g, c.b));
      },
      onComplete: () => { this.host.light.paint(b.img, color); b.lerp = undefined; },
    });
  }

  /* ── Notice board ───────────────────────────────────────────────────── */

  private sheetSlot(i: number): Pt {
    const a = this.board!.anchor;
    // Three columns across the cork face (the kiosk is a 2x2 stamp above
    // its anchor); the shallow y offsets keep the pins from lining up.
    return { x: a.x - 9 + i * 8, y: a.y - 27 + (i % 2) * 2 };
  }

  private setHeadlines(headlines: string[], animate: boolean) {
    if (!this.board) { this.headlines = headlines; return; }
    const same = headlines.length === this.headlines.length && headlines.every((h, i) => h === this.headlines[i]);
    if (same) return;
    const key = ensureSheetTexture(this.scene);
    const b = this.board;
    // Rebuild the pinned set; only a newly appended sheet drops in.
    const appended = animate && headlines.length > 0
      && this.headlines.length < headlines.length
      && headlines.slice(0, this.headlines.length).every((h, i) => h === this.headlines[i]);
    for (const sheet of b.sheets) sheet.destroy();
    b.sheets = [];
    headlines.forEach((_, i) => {
      const p = this.sheetSlot(i);
      const sheet = this.scene.add.image(p.x, p.y, key).setOrigin(0.5, 0).setDepth(propDepth(b.anchor.y) + 0.5);
      b.sheets.push(sheet);
      if (appended && i === headlines.length - 1) {
        sheet.setY(p.y - 18).setAlpha(0.6);
        this.scene.tweens.add({
          targets: sheet,
          y: p.y,
          alpha: 1,
          duration: 260,
          ease: "Stepped",
          easeParams: [4],
        });
      }
    });
    this.headlines = headlines;
  }

  /* ── Polling place ──────────────────────────────────────────────────── */

  private setPollingOpen(open: boolean, animate: boolean) {
    if (open === this.pollingOpen) return;
    this.pollingOpen = open;
    if (!open) { this.clearPoll(); return; }
    const a = this.pollAnchor;
    if (!a) return;
    const depth = propDepth(a.y + 12);
    const place = (key: string | null, x: number, y: number, d = depth): Phaser.GameObjects.Image | null => {
      if (!key) return null;
      const img = this.scene.add.image(x, y, key).setOrigin(0.5, 1).setDepth(d);
      this.host.light.stand(img, x, y);
      this.pollObjects.push(img);
      return img;
    };
    const items: Array<Phaser.GameObjects.Image | null> = [];
    // The ballot box out on the apron, just right of the door; the VOTE sign
    // on whichever side of the door the map left clear of lamp posts.
    const box = { x: a.x + BOX.x, y: a.y + BOX.y };
    items.push(place(ensureSingleTexture(this.scene, "ballot_box"), box.x, box.y, propDepth(box.y)));
    items.push(place(ensureStampTexture(this.scene, "vote_sign"), a.x + this.signSide(a), a.y + 4, propDepth(a.y + 4)));
    this.clearBox = this.host.putDown({ x: box.x - 6, y: box.y - 5, w: 12, h: 6 });
    // A post, a rope and a post by the queue, where the map found room.
    const lane = this.ropeAnchor;
    if (lane) {
      const stanchion = ensureSingleTexture(this.scene, "stanchion");
      items.push(place(stanchion, lane.x - 10, lane.y, propDepth(lane.y)));
      items.push(place(ensureSingleTexture(this.scene, "rope_h"), lane.x, lane.y, propDepth(lane.y)));
      items.push(place(stanchion, lane.x + 10, lane.y, propDepth(lane.y)));
    }
    // The door stands open: the last voters arrive in its light.
    this.pollLight = this.host.light.map.add({ x: a.x, y: a.y + 14, rx: 88, ry: 52, color: 0xffd49a, power: 0.85 });
    if (!animate) return;
    items.forEach((img, i) => {
      if (!img) return;
      img.setScale(1, 0.1);
      this.scene.tweens.add({
        targets: img,
        scaleY: 1,
        duration: 220,
        delay: 70 * i,
        ease: "Stepped",
        easeParams: [3],
      });
    });
  }

  private clearPoll() {
    for (const o of this.pollObjects) o.destroy();
    this.pollObjects = [];
    this.clearBox?.();
    this.clearBox = undefined;
    if (this.pollLight) this.host.light.map.remove(this.pollLight);
    this.pollLight = undefined;
  }

  /* ── Results ────────────────────────────────────────────────────────── */

  private setResults(env: CivicEnv | null, animate: boolean) {
    if (!env) { this.clearResults(); return; }
    const winner = env.result?.winner ?? null;
    const color = winner ? hexToInt(this.host.optionColor(winner)) : CREAM;

    // Bunting along the civic wall.
    if (this.buntingAnchor && (this.bunting.length === 0 || this.buntingColor !== color)) {
      const a = this.buntingAnchor;
      const span = Math.max(2, Math.min(16, Number(a.props?.span) || 6));
      const key = ensureSingleTexture(this.scene, "bunting_h");
      if (this.bunting.length === 0 && key) {
        const x0 = a.x - (span * 16) / 2 + 8;
        for (let i = 0; i < span; i++) {
          const flag = this.scene.add.image(x0 + i * 16, a.y, key).setOrigin(0.5, 1).setDepth(propDepth(a.y));
          this.host.light.stand(flag, x0 + i * 16, a.y, false);
          this.host.light.paint(flag, color);
          this.bunting.push(flag);
          if (animate) {
            flag.setAlpha(0).setY(a.y - 6);
            this.scene.tweens.add({ targets: flag, alpha: 1, y: a.y, duration: 200, delay: 60 * i, ease: "Stepped", easeParams: [3] });
          }
        }
      } else {
        for (const flag of this.bunting) this.host.light.paint(flag, color);
      }
      this.buntingColor = color;
    }

    this.tallyRows = Object.values(env.result?.tally ?? env.tally).filter((n) => n > 0).length;

    // Brazier: lit in the evening once results are in.
    this.brazierLit = Boolean(this.brazierAnchor);
    this.syncLights();
  }

  private clearResults() {
    for (const flag of this.bunting) flag.destroy();
    this.bunting = [];
    this.buntingColor = null;
    this.tallyRows = 0;
    this.brazierLit = false;
    this.syncLights();
  }

  /* ── Lights ─────────────────────────────────────────────────────────── */

  private syncLights() {
    const wantFire = this.brazierLit && DARK_PARTS.has(this.part) && Boolean(this.brazierAnchor);
    if (wantFire && !this.fire) {
      const a = this.brazierAnchor!;
      if (!this.scene.textures.exists("campfire")) return;
      const total = this.scene.textures.get("campfire").frameTotal - 1;
      if (!this.scene.anims.exists("campfire-burn") && total > 1) {
        this.scene.anims.create({
          key: "campfire-burn",
          frames: this.scene.anims.generateFrameNumbers("campfire", { start: 0, end: total - 1 }),
          frameRate: 8,
          repeat: -1,
        });
      }
      this.fire = this.scene.add.sprite(a.x, a.y - 8, "campfire").setOrigin(0.5, 1).setScale(0.6).setDepth(propDepth(a.y) + 0.5);
      if (this.scene.anims.exists("campfire-burn") && !reducedMotion()) this.fire.play("campfire-burn");
      this.fireLight = this.host.light.map.add({ x: a.x, y: a.y - 4, rx: 104, ry: 66, color: 0xff9d4e, power: 1, flicker: 0.24 });
    } else if (!wantFire && this.fire) {
      this.fire.destroy();
      this.fire = undefined;
      if (this.fireLight) this.host.light.map.remove(this.fireLight);
      this.fireLight = undefined;
    }
  }
}
