/**
 * edge — where the paint gives out.
 *
 * No picture in the almanac ends in a straight line. A wash of watercolour
 * reaches a little further here and stops short there, pools unevenly, and
 * dries darkest at its rim. These are masks: the paper that shows through is
 * the page itself, whatever colour the hour has made it.
 */
import { mulberry32 } from "../../lib/hash";

interface WashShape {
  /** The box being masked, in the picture's own pixels. */
  width: number;
  height: number;
  /** Where the rim lies on average, measured in from the box's edge. */
  inset: number;
  /** How far the rim wanders either way. Keep it under `inset`, or the box
   *  itself shows as a straight edge. */
  rough: number;
  /** Bare paper to full paint. */
  soft: number;
  /** How round the corners are. */
  corner?: number;
  /** How much a dry brush skips at the rim, in pixels. */
  dry?: number;
  /** Paint left in the body once it has dried, and at the rim: 0..1. */
  body?: number;
  rim?: number;
  seed?: number;
}

const SCALE = 0.4;
const drawn = new Map<string, string>();

const ease = (t: number) => t * t * (3 - 2 * t);
const clamp = (v: number) => Math.max(0, Math.min(1, v));

/** Smooth value noise on a grid of `cells`, centred on zero, -1..1. */
function lattice(rng: () => number, cells: number, aspect: number): (u: number, v: number) => number {
  const cols = cells + 2;
  const rows = Math.ceil(cells / aspect) + 2;
  const grid = Float32Array.from({ length: cols * rows }, () => rng() * 2 - 1);
  return (u, v) => {
    const x = u * cells;
    const y = (v * cells) / aspect;
    const i = Math.floor(x);
    const j = Math.floor(y);
    const fx = ease(x - i);
    const fy = ease(y - j);
    const o = j * cols + i;
    return (grid[o] * (1 - fx) + grid[o + 1] * fx) * (1 - fy) + (grid[o + cols] * (1 - fx) + grid[o + cols + 1] * fx) * fy;
  };
}

/** A CSS image whose alpha is the shape of the wash. */
export function washMask(shape: WashShape): string {
  const key = JSON.stringify(shape);
  const known = drawn.get(key);
  if (known) return known;
  const { width, height, inset, rough, soft, corner: round = 80, dry = Math.min(3, soft * 0.4), body = 1, rim = body, seed = 1 } = shape;
  const w = Math.max(8, Math.round(width * SCALE));
  const h = Math.max(8, Math.round(height * SCALE));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) return "none";
  const rng = mulberry32(seed);
  const aspect = width / height;
  const broad = lattice(rng, 6, aspect);
  const mid = lattice(rng, 17, aspect);
  const fine = lattice(rng, 47, aspect);
  const grain = lattice(rng, 160, aspect);
  const pool = lattice(rng, 9, aspect);
  const image = ctx.createImageData(w, h);
  const corner = inset + round;
  for (let y = 0, i = 3; y < h; y++) {
    const v = y / h;
    const py = (y + 0.5) / SCALE;
    const dy = Math.min(py, height - py);
    for (let x = 0; x < w; x++, i += 4) {
      const u = x / w;
      const px = (x + 0.5) / SCALE;
      const dx = Math.min(px, width - px);
      // Distance in from the box, turning its corners instead of cutting them.
      const inside = dx < corner && dy < corner ? corner - Math.hypot(corner - dx, corner - dy) : Math.min(dx, dy);
      if (inside > inset + rough + soft * 8) {
        image.data[i] = Math.round(255 * clamp(body + (rim - body) * 0.3 * pool(u, v)));
        continue;
      }
      const wander = broad(u, v) * 0.6 + mid(u, v) * 0.28 + fine(u, v) * 0.12;
      const depth = inside - inset + wander * rough + grain(u, v) * dry;
      const paint = ease(clamp(depth / soft));
      const drying = Math.exp(-Math.max(0, depth - soft * 0.8) / (soft * 1.3));
      const thick = body + (rim - body) * Math.max(drying, 0.3 * pool(u, v));
      image.data[i] = Math.round(255 * paint * clamp(thick));
    }
  }
  ctx.putImageData(image, 0, 0);
  const url = `url("${canvas.toDataURL()}")`;
  drawn.set(key, url);
  return url;
}
