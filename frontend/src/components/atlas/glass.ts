/**
 * glass — whatever has a light in it after dark, found by its colour.
 *
 * The art kit keeps a handful of colours for glass and lamps alone, the same
 * in every season, so that they can be found again and repainted lit. The
 * atlas reads them straight off the painting: there is no list of windows to
 * keep in step with it. Pure module.
 */
import { lit as KIT } from "../../game/stampDefs.json";

export interface Rect { x: number; y: number; w: number; h: number }

export interface Pane extends Rect {
  /** Its pixels, as (y * width + x), and the colour of each one lit. */
  cells: number[];
  lit: string[];
}

/** Panes with only a glazing bar between them are one window, and one light. */
export interface Window extends Rect { panes: Pane[] }

const rgb = (hex: string) => parseInt(hex.slice(1), 16);

/** Painted, and lit: the kit's own table, and the globe of a street lamp,
 *  which a town lights from outside. */
const LIT = new Map<number, string>(
  [...KIT, ["#a3b0a8", "#efbf6e"], ["#c9d2c6", "#ffe2a0"], ["#eef0e2", "#fff7dc"]].map(([painted, lit]) => [rgb(painted), lit]),
);

/** Fewer pixels than this are a stray, not a pane. */
const SMALLEST = 3;

/** Every pane inside `areas` (the whole picture when there are none). */
export function findGlass(pixels: Uint8ClampedArray, width: number, height: number, areas?: readonly Rect[]): Pane[] {
  const seen = new Uint8Array(width * height);
  const litAt = (i: number) => LIT.get((pixels[i * 4] << 16) | (pixels[i * 4 + 1] << 8) | pixels[i * 4 + 2]);
  const panes: Pane[] = [];
  for (const area of areas ?? [{ x: 0, y: 0, w: width, h: height }]) {
    const x0 = Math.max(0, Math.floor(area.x));
    const y0 = Math.max(0, Math.floor(area.y));
    const x1 = Math.min(width, Math.ceil(area.x + area.w));
    const y1 = Math.min(height, Math.ceil(area.y + area.h));
    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++) {
        const start = y * width + x;
        if (seen[start] || litAt(start) === undefined) continue;
        const pane = flood(start, width, height, seen, litAt);
        if (pane.cells.length >= SMALLEST) panes.push(pane);
      }
    }
  }
  return panes;
}

function flood(start: number, width: number, height: number, seen: Uint8Array, litAt: (i: number) => string | undefined): Pane {
  const cells: number[] = [];
  const lit: string[] = [];
  const queue = [start];
  seen[start] = 1;
  let [left, top, right, bottom] = [start % width, Math.floor(start / width), start % width, Math.floor(start / width)];
  while (queue.length > 0) {
    const i = queue.pop() as number;
    const x = i % width;
    const y = Math.floor(i / width);
    cells.push(i);
    lit.push(litAt(i) as string);
    left = Math.min(left, x);
    right = Math.max(right, x);
    top = Math.min(top, y);
    bottom = Math.max(bottom, y);
    for (const [nx, ny] of [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]]) {
      if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
      const n = ny * width + nx;
      if (seen[n] || litAt(n) === undefined) continue;
      seen[n] = 1;
      queue.push(n);
    }
  }
  return { x: left, y: top, w: right - left + 1, h: bottom - top + 1, cells, lit };
}

/** Groups panes into windows: neighbors at most `bar` pixels apart. */
export function windowsOf(panes: readonly Pane[], bar = 4): Window[] {
  const left = new Set(panes);
  const out: Window[] = [];
  for (const first of panes) {
    if (!left.delete(first)) continue;
    const group = [first];
    for (let i = 0; i < group.length; i++) {
      for (const p of left) {
        const a = group[i];
        const near = p.x <= a.x + a.w + bar && a.x <= p.x + p.w + bar && p.y <= a.y + a.h + bar && a.y <= p.y + p.h + bar;
        if (near) { left.delete(p); group.push(p); }
      }
    }
    const x = Math.min(...group.map((p) => p.x));
    const y = Math.min(...group.map((p) => p.y));
    out.push({
      x, y, panes: group,
      w: Math.max(...group.map((p) => p.x + p.w)) - x,
      h: Math.max(...group.map((p) => p.y + p.h)) - y,
    });
  }
  return out;
}
