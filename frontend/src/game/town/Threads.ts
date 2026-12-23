/**
 * Threads — who moved whom.
 *
 * When a day's talking is over, what people took from each other becomes
 * visible for a moment. From everyone whose words are on record as a reason,
 * a grain of light goes up over the roofs and comes down where it was kept,
 * and the way it went stays lit behind it. A town of separate houses turns
 * out to be one piece of cloth.
 *
 * Every thread is an influence the record cites for that day. Its brightness
 * is the weight it was given; its colour is where the speaker stood. Nothing
 * says whether it was right.
 *
 * Asked for in the middle of the day, they come with a dusk of their own, so
 * that they can be read, and stay until they are put away.
 */
import Phaser from "phaser";
import { WORLD_H, WORLD_W, type Pt } from "../NavGrid";
import { reducedMotion } from "../../lib/motion";
import { glowTexture } from "./LightMap";

export interface Thread {
  from: string;
  to: string;
  /** Stance colour of whoever spoke, or null for undecided. */
  color: string | null;
  /** 0..1 as the record weighs it. */
  weight: number;
}

interface Strand { a: Pt; b: Pt; lift: number; length: number; color: number; ink: number; at: number; ms: number }

const PLAIN = 0xfff2cf;
/** World px between grains, and px travelled per second. */
const GRAIN = 6;
const SPEED = 300;
const LINGER_MS = 2400;
const FADE_MS = 900;
/** Over the roofs, under the weather. */
const DEPTH = 5300;
const DUSK = 0x1b1a36;

export class Threads {
  private readonly ink: Phaser.GameObjects.Graphics;
  /** The grain itself, one per thread, with a little light around it. */
  private readonly heads: Phaser.GameObjects.Image[] = [];
  private strands: Strand[] = [];
  private t = 0;
  private end = 0;
  /** Kept up until told otherwise. */
  private held = false;
  private readonly dusk: Phaser.GameObjects.Rectangle;
  /** How dark the town goes for them, and how dark it is now. */
  private hush = 0;
  private shade = 0;

  constructor(private readonly scene: Phaser.Scene) {
    this.dusk = scene.add.rectangle(WORLD_W / 2, WORLD_H / 2, WORLD_W * 2, WORLD_H * 2, DUSK).setDepth(DEPTH - 1).setVisible(false);
    this.ink = scene.add.graphics().setDepth(DEPTH).setBlendMode(Phaser.BlendModes.ADD);
  }

  /** They were asked for: they run on their own time, even on pause. */
  get kept(): boolean { return this.held || this.shade > 0; }

  /**
   * Draw them. `where` finds somebody (their door, when they are inside).
   * Two threads between the same two people are one stronger thread.
   */
  show(threads: Thread[], where: (id: string) => Pt | null, opts: { hold?: boolean; hush?: number } = {}): void {
    const by = new Map<string, Thread>();
    for (const t of threads) {
      if (t.from === t.to) continue;
      const key = `${t.from}>${t.to}`;
      const known = by.get(key);
      by.set(key, known ? { ...known, weight: Math.min(1, known.weight + t.weight) } : { ...t });
    }
    this.strands = [...by.values()].flatMap((t, i) => {
      const from = where(t.from);
      const to = where(t.to);
      if (!from || !to) return [];
      const a = { x: from.x, y: from.y - 20 };
      const b = { x: to.x, y: to.y - 14 };
      const d = Math.hypot(b.x - a.x, b.y - a.y);
      if (d < 12) return [];
      const lift = 16 + d * 0.24;
      return [{
        a, b, lift, length: d * 1.18, color: t.color ? Phaser.Display.Color.HexStringToColor(t.color).color : PLAIN,
        ink: 0.5 + 0.5 * Math.min(1, t.weight * 1.6), at: i * 90, ms: 260 + ((d * 1.18) / SPEED) * 1000,
      }];
    });
    this.t = 0;
    this.held = Boolean(opts.hold);
    this.hush = this.held ? opts.hush ?? 0 : 0;
    this.end = Math.max(0, ...this.strands.map((s) => s.at + s.ms)) + LINGER_MS;
    if (reducedMotion()) this.t = this.end - LINGER_MS;
  }

  /** Let them go out. */
  release(): void {
    this.held = false;
    this.hush = 0;
    // Kept ones are long past the end they would have had.
    this.end = this.t + Math.min(FADE_MS, Math.max(0, this.end - this.t) || FADE_MS);
  }

  clear(): void {
    this.strands = [];
    this.held = false;
    this.hush = this.shade = 0;
    this.dusk.setVisible(false);
    this.ink.clear();
    for (const h of this.heads) h.setVisible(false);
  }

  private settleDusk(ms: number): void {
    if (this.shade === this.hush) return;
    this.shade += (this.hush - this.shade) * (reducedMotion() ? 1 : 1 - Math.exp(-ms / 240));
    if (Math.abs(this.hush - this.shade) < 0.01) this.shade = this.hush;
    this.dusk.setAlpha(this.shade).setVisible(this.shade > 0);
  }

  update(ms: number): void {
    this.settleDusk(ms);
    if (this.strands.length === 0) return;
    this.t += ms;
    if (!this.held && this.t >= this.end) return this.clear();
    const out = this.held ? 1 : Math.min(1, (this.end - this.t) / FADE_MS);
    const g = this.ink.clear();
    this.strands.forEach((s, at) => {
      const u = (this.t - s.at) / s.ms;
      const lamp = this.heads[at] ?? (this.heads[at] = this.scene.add.image(0, 0, glowTexture(this.scene)).setBlendMode(Phaser.BlendModes.ADD).setDepth(DEPTH + 1));
      lamp.setVisible(u > 0 && u < 1.6);
      if (u <= 0) return;
      const head = Math.min(1, u) ** 0.86;
      const n = Math.max(3, Math.round(s.length / GRAIN));
      const on = (k: number) => ({
        x: s.a.x + (s.b.x - s.a.x) * k,
        y: s.a.y + (s.b.y - s.a.y) * k - Math.sin(Math.PI * k) * s.lift,
      });
      for (let i = 0; i <= n && i / n <= head; i++) {
        const k = i / n;
        // Where it has just been is brightest; the rest settles to a thread.
        const fresh = u < 1.4 ? Math.max(0, 1 - (head - k) * 4) * Math.min(1, (1.4 - u) * 2.5) : 0;
        const shimmer = 0.8 + 0.2 * Math.sin(this.t / 240 + i * 0.9 + s.a.x);
        const { x, y } = on(k);
        g.fillStyle(s.color, out * s.ink * ((this.held ? 0.85 : 0.62) * shimmer + 0.38 * fresh));
        g.fillRect(Math.round(x) - 1, Math.round(y) - 1, 2, 2);
        if (fresh > 0.2) g.fillStyle(0xfffaea, out * fresh * 0.9).fillRect(Math.round(x) - 1, Math.round(y) - 1, 2, 2);
      }
      const p = on(head);
      const glow = u < 1 ? 1 : Math.max(0, 1 - (u - 1) / 0.6);
      lamp.setPosition(p.x, p.y).setTint(s.color).setAlpha(out * glow * 0.9).setDisplaySize(26 + (1 - glow) * 26, 26 + (1 - glow) * 18);
    });
  }

  destroy(): void {
    this.dusk.destroy();
    this.ink.destroy();
    for (const h of this.heads) h.destroy();
  }
}
