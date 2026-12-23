import Phaser from "phaser";
import type { TownId } from "../types/messages";

/**
 * Canvas pixels per CSS pixel. A live binding: it follows the display.
 *
 * Pixel art has no detail finer than a texel, so there is nothing to gain
 * from drawing it at a phone's full 3x and a great deal to lose in fill. The
 * canvas is drawn at a whole-number fraction of the physical pixels and the
 * browser enlarges it by exactly that number, so every texel covers the same
 * count of physical pixels and nothing shimmers. Type is never drawn in the
 * canvas; the DOM sets it at full resolution on top.
 *
 * Phaser runs in `Scale.NONE`: `installDprScale` keeps the backing store at
 * the parent's CSS size x RENDER_DPR and the scale manager's `zoom` shrinks
 * the canvas's CSS box back down. `scale.width`, pointer coordinates and
 * every camera zoom are therefore in canvas pixels.
 */
export let RENDER_DPR: number = 1;

/** Canvas budget in megapixels by quality tier. */
export const FILL_BUDGET = { full: 2.4, balanced: 1.3, light: 0.75 } as const;
export type QualityTier = keyof typeof FILL_BUDGET;
let budget: number = FILL_BUDGET.full;
export function setFillBudget(tier: QualityTier): void { budget = FILL_BUDGET[tier]; }

/** Pick the fraction for a parent of this CSS size and make it current. */
export function chooseRenderRatio(cssWidth: number, cssHeight: number, dpr = window.devicePixelRatio || 1): number {
  const megapixels = (cssWidth * dpr * cssHeight * dpr) / 1e6;
  const most = Math.max(1, Math.round(dpr) + (budget < FILL_BUDGET.full ? 1 : 0));
  let d = 1;
  while (d < most && megapixels / (d * d) > budget) d++;
  RENDER_DPR = dpr / d;
  return RENDER_DPR;
}

export const GAME_CONFIG: Phaser.Types.Core.GameConfig = {
  type: Phaser.AUTO,
  width: 1200,
  height: 800,
  backgroundColor: "#f0e8d8",
  pixelArt: true,
  antialias: false,
  roundPixels: false,
  // Phaser reserves hundreds of megabytes for effects this game never uses,
  // and an audio context the soundscape does not share.
  disablePreFX: true,
  disablePostFX: true,
  audio: { noAudio: true },
  loader: { maxParallelDownloads: 32 },
  // Phaser's smoothing counts every frame as a sixtieth of a second while the
  // window is not focused, and for two seconds after it is: at thirty frames
  // everybody would walk at half speed, and the story would leave them behind.
  fps: { smoothStep: false },
  banner: false,
  scale: {
    // `width`/`height` above stay the 1200x800 WORLD size the scenes read
    // from `game.config`; the canvas itself is sized by installDprScale.
    mode: Phaser.Scale.NONE,
    zoom: 1,
    autoRound: false,
  },
};

/* ── Per-town tilemap keys ─────────────────────────────────── */

/** Tilemap cache key for a town — works for any scenario's town ids. */
export function townMapKey(townId: TownId): string {
  return `${townId}-map`;
}

/* ── Town Background / Accent Colors ───────────────────────── */
//
// Runtime scenario payloads own the primary UI colors. These deterministic
// fallbacks give procedural/loading art a deliberate palette for any town id.

/** Warm, parchment-compatible accent palette for unknown towns. */
const GENERIC_ACCENTS = [
  "#C08A4E", // amber oak
  "#7A9E7E", // river sage
  "#B0713A", // terracotta
  "#5A6FA8", // dusk slate-blue
  "#3E8E5A", // meadow green
  "#A8687E", // rosewood
];

function stableHash(value: string): number {
  let h = 2166136261;
  for (let i = 0; i < value.length; i++) {
    h ^= value.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

/** Seeded-but-stable accent used before scenario metadata resolves. */
export function townAccent(townId: TownId): string {
  return GENERIC_ACCENTS[stableHash(townId) % GENERIC_ACCENTS.length];
}

