/**
 * Governor — a steady picture on any device.
 *
 * It watches the time between frames and, when a device cannot keep up, asks
 * for less: first fewer pixels, then a coarser light map and bare ground
 * where shadows would move. What it gives up is never something the story
 * needs. It steps down as soon as it is sure, and up again only once, after
 * a long stretch without a single late frame. Pure: the scene feeds it time.
 */
import type { QualityTier } from "../config";

const TIERS: readonly QualityTier[] = ["full", "balanced", "light"];
/** Frames judged together: a second and a half at 60 a second. */
const WINDOW = 90;
/** A frame that took this long missed its turn on a 60 Hz screen. */
const LATE_MS = 24;
/** More than this share of late frames is a struggle, not a hiccup. */
const STRUGGLE = 0.2;
const CLEAN_MS = 12_000;
/** Opening a town or changing its size is allowed to stutter. */
const GRACE_MS = 2500;

export class Governor {
  tier: QualityTier;
  private frames = 0;
  private late = 0;
  private clean = 0;
  private grace = GRACE_MS;
  private climbs = 1;

  constructor(start: QualityTier = "full") { this.tier = start; }

  /** Something heavy is about to happen on purpose. */
  excuse(): void {
    this.grace = GRACE_MS;
    this.frames = this.late = 0;
  }

  /** One frame of real time. Returns the new tier when it has to change. */
  frame(ms: number): QualityTier | null {
    // A tab coming back is not a slow device.
    if (ms > 400) { this.excuse(); return null; }
    if (this.grace > 0) { this.grace -= ms; return null; }
    this.frames++;
    if (ms > LATE_MS) { this.late++; this.clean = 0; } else this.clean += ms;
    const at = TIERS.indexOf(this.tier);
    if (this.clean >= CLEAN_MS && at > 0 && this.climbs > 0) {
      this.climbs--;
      return this.move(TIERS[at - 1]);
    }
    if (this.frames < WINDOW) return null;
    const struggling = this.late / this.frames > STRUGGLE;
    this.frames = this.late = 0;
    return struggling && at < TIERS.length - 1 ? this.move(TIERS[at + 1]) : null;
  }

  private move(tier: QualityTier): QualityTier {
    this.tier = tier;
    this.clean = 0;
    this.excuse();
    return tier;
  }
}
