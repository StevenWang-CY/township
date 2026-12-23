/**
 * Motes — what someone said, kept.
 *
 * Every change of mind on record names its cause, and it usually lands hours
 * after the conversation that caused it. A mote is the thread between the
 * two: at the line that will matter, a grain of light in the speaker's colour
 * drifts across and stays by the listener's shoulder. It is still there that
 * evening. When their mind changes, the motes they carry sink into the ring
 * at their feet, and the ring takes its new colour from them.
 *
 * Every option gets the same treatment, and undecided speakers give plain
 * light: the motion says that something moved, never which way is better.
 */
import Phaser from "phaser";
import type { AgentSprite } from "../AgentSprite";
import type { Pt } from "../NavGrid";
import { reducedMotion } from "../../lib/motion";
import { glowTexture } from "./LightMap";

const PLAIN = 0xfff2cf;
const KEEP = 3;
/** One of them sinking in, and how far behind it the next one is. */
const SINK_MS = 1100;
const SINK_GAP = 0.28;
/** Where kept motes hover, relative to the feet. */
const REST: ReadonlyArray<Pt> = [{ x: 10, y: -25 }, { x: -11, y: -22 }, { x: 8, y: -33 }];

interface Mote {
  core: Phaser.GameObjects.Image;
  glow: Phaser.GameObjects.Image;
  /** Flight from one person to another, or into the ring. */
  from: Pt;
  t: number;
  ms: number;
  phase: number;
}

export class Motes {
  private readonly kept = new Map<AgentSprite, Mote[]>();
  private readonly sinking: Array<{ mote: Mote; into: AgentSprite; done?: () => void }> = [];
  private readonly still = (who: AgentSprite): boolean => reducedMotion() || who.isIndoors();

  constructor(private readonly scene: Phaser.Scene) {}

  private make(color: string | null, at: Pt): Mote {
    const tint = color ? Phaser.Display.Color.HexStringToColor(color).color : PLAIN;
    const glow = this.scene.add.image(at.x, at.y, glowTexture(this.scene))
      .setTint(tint).setBlendMode(Phaser.BlendModes.ADD).setDisplaySize(15, 15).setAlpha(0.75);
    const core = this.scene.add.image(at.x, at.y, "__WHITE").setTint(0xfffaea).setDisplaySize(2, 2);
    return { core, glow, from: { ...at }, t: 1, ms: 1, phase: Math.random() * 6.28 };
  }

  count(who: AgentSprite): number { return this.kept.get(who)?.length ?? 0; }

  /** Something `from` said stays with `to`. `still`: it already has. */
  give(from: Pt | null, to: AgentSprite, color: string | null, still = false): void {
    const held = this.kept.get(to) ?? [];
    if (held.length >= KEEP) return;
    const start = from ?? { x: to.x, y: to.y - 74 };
    const mote = this.make(color, start);
    if (!still && !this.still(to)) Object.assign(mote, { t: 0, ms: 900, from: start });
    held.push(mote);
    this.kept.set(to, held);
    to.once(Phaser.GameObjects.Events.DESTROY, () => this.drop(to));
  }

  /** How long what they kept will take to sink in. */
  sinkMs(who: AgentSprite): number {
    const n = this.count(who);
    return n === 0 || this.still(who) ? 0 : SINK_MS * (1 + SINK_GAP * (n - 1));
  }

  /** What they kept starts to become what they think. */
  sink(into: AgentSprite): void {
    const held = this.kept.get(into) ?? [];
    this.kept.delete(into);
    if (this.still(into)) return held.forEach((m) => this.free(m));
    held.forEach((mote, i) => {
      mote.from = { x: mote.core.x, y: mote.core.y };
      mote.t = -i * SINK_GAP;
      mote.ms = SINK_MS;
      this.sinking.push({ mote, into });
    });
  }

  /** Now, or as soon as the last of it has sunk in. */
  whenSunk(into: AgentSprite, done: () => void): void {
    const last = this.sinking.filter((s) => s.into === into).at(-1);
    if (last) last.done = done;
    else done();
  }

  update(ms: number, now: number): void {
    for (const [who, held] of this.kept) {
      const hidden = who.isIndoors() || !who.visible;
      held.forEach((m, i) => {
        m.t = Math.min(1, m.t + ms / m.ms);
        const rest = REST[i];
        const bob = Math.sin(now / 900 + m.phase);
        const goal = { x: who.x + rest.x + Math.cos(now / 1300 + m.phase) * 2, y: who.y + rest.y + bob * 1.6 };
        const e = m.t * m.t * (3 - 2 * m.t);
        // An arc, like something handed over carefully.
        const lift = Math.sin(Math.PI * e) * 11;
        this.put(m, m.from.x + (goal.x - m.from.x) * e, m.from.y + (goal.y - m.from.y) * e - lift, who.depth + 0.4, 0.62 + 0.2 * bob, hidden);
      });
    }
    const sunk: Array<() => void> = [];
    for (let i = this.sinking.length - 1; i >= 0; i--) {
      const s = this.sinking[i];
      const m = s.mote;
      m.t += ms / m.ms;
      if (m.t < 0) continue;
      const e = Math.min(1, m.t);
      const k = e * e;
      // Around once and down, into the ring.
      const a = m.phase + e * 5.2;
      const r = 12 * (1 - k * 0.2);
      const ring = { x: s.into.x + Math.cos(a) * r, y: s.into.y + Math.sin(a) * r * 0.42 - (1 - k) * 18 };
      this.put(m, m.from.x + (ring.x - m.from.x) * Math.min(1, e * 1.8), m.from.y + (ring.y - m.from.y) * Math.min(1, e * 1.8), s.into.depth + 0.4, 0.9 * (1 - Math.max(0, e - 0.8) * 5), false);
      if (m.t < 1) continue;
      this.sinking.splice(i, 1);
      this.free(m);
      if (s.done) sunk.push(s.done);
    }
    for (const done of sunk) done();
  }

  private put(m: Mote, x: number, y: number, depth: number, alpha: number, hidden: boolean): void {
    m.core.setPosition(x, y).setDepth(depth + 0.01).setAlpha(Math.min(1, alpha * 1.2)).setVisible(!hidden);
    m.glow.setPosition(x, y).setDepth(depth).setAlpha(alpha).setVisible(!hidden);
  }

  private free(m: Mote): void {
    m.core.destroy();
    m.glow.destroy();
  }

  private drop(who: AgentSprite): void {
    for (const m of this.kept.get(who) ?? []) this.free(m);
    this.kept.delete(who);
  }

  clear(): void {
    for (const who of [...this.kept.keys()]) this.drop(who);
    for (const s of this.sinking) this.free(s.mote);
    this.sinking.length = 0;
  }
}
