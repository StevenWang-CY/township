/**
 * Peepers in spring, crickets in summer.
 *
 * Each has its own pitch and its own pulse, and none of them listens for the
 * beat: a dozen clocks that never agree is what makes a chorus shimmer
 * instead of tick. They call for a while and rest for a while.
 */
import { fnv1a, mulberry32 } from "../../hash.ts";
import { range, type Rng } from "../dsp.ts";
import type { Layer } from "../mix.ts";
import { LEAD, type Caller, type Turn } from "./turn.ts";

interface Voice { due: number; left: number; every: number; pitch: number; side: number; near: number; take: number }

class Chorus implements Caller {
  private readonly rng: Rng;
  private readonly voices: Voice[];

  constructor(
    town: string,
    private readonly layer: Layer,
    /** What the shelf calls one call. */
    private readonly call: string,
    size: number,
    /** Seconds between calls, slowest and quickest caller. */
    private readonly pulse: readonly [number, number],
    private readonly takes = 4,
  ) {
    const rng = mulberry32(fnv1a(`${layer}|${town}`));
    this.rng = rng;
    this.voices = Array.from({ length: size }, (_, i) => ({
      due: -1, left: 0, every: range(rng, pulse[0], pulse[1]), pitch: range(rng, 0.955, 1.05),
      // The first few are close, the rest are the dark behind them.
      side: range(rng, -0.9, 0.9), near: i < 3 ? range(rng, 0.6, 0.9) : range(rng, 0.22, 0.5), take: i % takes,
    }));
  }

  tick(turn: Turn): void {
    const presence = turn.mix[this.layer];
    const { rng } = this;
    const awake = presence < 0.02 ? 0 : Math.max(1, Math.round(presence * this.voices.length));
    const takes = awake > 0 ? Array.from({ length: this.takes }, (_, i) => turn.shelf.get(`${this.call}|${i}`)) : [];
    const water = turn.scene.places?.water[0];
    const lean = water ? turn.where(water, 0).x * 0.5 : 0;
    // The far ones wake first, so dusk comes from the edge of town.
    this.voices.forEach((v, i) => {
      if (this.voices.length - i > awake) { v.due = -1; return; }
      const call = takes[v.take];
      if (!call) return;
      // Awake means already calling: a night can be over in three seconds.
      if (v.due < 0) {
        v.due = turn.now + rng() * v.every;
        v.left = Math.floor(range(rng, 6, 30));
      }
      while (v.due < turn.until) {
        const at = Math.max(v.due, turn.now + LEAD);
        if (v.left-- <= 0) {
          v.left = Math.floor(range(rng, 9, 34));
          v.due = at + range(rng, 1.2, 6);
          v.every = range(rng, this.pulse[0], this.pulse[1]);
          continue;
        }
        turn.desk.play(call, turn.strips[this.layer], { at, gain: range(rng, 0.7, 1), x: v.side * 0.8 + lean, near: v.near, speed: v.pitch });
        v.due = at + v.every * range(rng, 0.93, 1.09);
      }
    });
  }
}

export const peepers = (town: string): Caller => new Chorus(town, "peepers", "peep", 14, [0.7, 1.3]);
export const crickets = (town: string): Caller => new Chorus(town, "crickets", "chirp", 6, [0.42, 0.7]);
