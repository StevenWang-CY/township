/**
 * faces — everybody on two small sheets.
 *
 * The ledger shows the same people hundreds of times. A canvas each would
 * cost the page a quarter of a second before it said anything, so the same
 * painter that dresses the town fills one sheet of faces and one of figures,
 * and every person on the page is a window onto it, at whole screen pixels
 * per texel.
 */
import type { Cast } from "../../game/people/cast";
import { FRAME_H, FRAME_W, Grid, paintFrame, writeFrame } from "../../game/people/painter";
import { paletteFor } from "../../game/people/palette";
import { poseAt } from "../../game/people/poses";

/** Texels per face: a head, any hat, and the shoulders. */
const CELL = 22;
/** Texels across a bust, as `Portrait` frames it. */
const BUST = 18;
const PER_ROW = 12;

interface Sheet { url: string; width: number; height: number }

export interface Everybody {
  faces: Sheet;
  figures: Sheet;
  at: Map<string, { column: number; row: number }>;
}

function blank(width: number, height: number): ImageData {
  return new ImageData(PER_ROW * width, height);
}

function publish(sheet: ImageData): Sheet {
  const canvas = document.createElement("canvas");
  canvas.width = sheet.width;
  canvas.height = sheet.height;
  canvas.getContext("2d")?.putImageData(sheet, 0, 0);
  return { url: canvas.toDataURL(), width: sheet.width, height: sheet.height };
}

export function paintEverybody(cast: Cast, ids: readonly string[]): Everybody {
  const rows = Math.max(1, Math.ceil(ids.length / PER_ROW));
  const faces = blank(CELL, rows * CELL);
  const figures = blank(FRAME_W, rows * FRAME_H);
  const at = new Map<string, { column: number; row: number }>();
  const grid = new Grid();
  const frame = new Uint8ClampedArray(FRAME_W * FRAME_H * 4);
  const margin = (FRAME_W - CELL) / 2;
  ids.forEach((id, k) => {
    const column = k % PER_ROW;
    const row = Math.floor(k / PER_ROW);
    at.set(id, { column, row });
    const look = cast.lookOf(id);
    frame.fill(0);
    paintFrame(grid, look, "down", poseAt("idle", 0, "down", look.elder));
    writeFrame(grid, paletteFor(look), frame, FRAME_W, 0, 0);
    for (let y = 0; y < FRAME_H; y++) {
      figures.data.set(frame.subarray(y * FRAME_W * 4, (y + 1) * FRAME_W * 4), ((row * FRAME_H + y) * figures.width + column * FRAME_W) * 4);
    }
    // One texel of air above the hair or the hat.
    const first = frame.findIndex((v, i) => i % 4 === 3 && v > 24);
    const top = Math.max(0, Math.floor((first - 3) / 4 / FRAME_W) - 1);
    for (let y = 0; y < CELL; y++) {
      const from = ((top + y) * FRAME_W + margin) * 4;
      faces.data.set(frame.subarray(from, from + CELL * 4), ((row * CELL + y) * faces.width + column * CELL) * 4);
    }
  });
  return { faces: publish(faces), figures: publish(figures), at };
}

export interface Window { backgroundSize: string; backgroundPosition: string }

/** Where to hang the sheet so that a face fills a window of `size` CSS pixels. */
export function faceWindow(all: Everybody, id: string, size: number, dpr: number): Window | null {
  const cell = all.at.get(id);
  if (!cell) return null;
  const texel = Math.max(1, Math.round((size * dpr) / BUST)) / dpr;
  const spare = Math.round((CELL - size / texel) / 2);
  return {
    backgroundSize: `${all.faces.width * texel}px ${all.faces.height * texel}px`,
    backgroundPosition: `${-(cell.column * CELL + spare) * texel}px ${-cell.row * CELL * texel}px`,
  };
}

/** The nearest size to `wanted` CSS pixels per texel that stays crisp. */
export function crispTexel(wanted: number, dpr: number): number {
  return Math.max(1, Math.round(wanted * dpr)) / dpr;
}

export function figureWindow(all: Everybody, id: string, texel: number): Window | null {
  const cell = all.at.get(id);
  if (!cell) return null;
  return {
    backgroundSize: `${all.figures.width * texel}px ${all.figures.height * texel}px`,
    backgroundPosition: `${-cell.column * FRAME_W * texel}px ${-cell.row * FRAME_H * texel}px`,
  };
}

export { FRAME_H, FRAME_W };
