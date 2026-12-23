#!/usr/bin/env node
/**
 * The README's faces, painted by the hand that paints them in town.
 *
 * Residents are not image files: the game draws each one from their entry in
 * the scenario's cast.json. This runs the same painter and saves the busts.
 *
 *   node scripts/capture/residents.mjs
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { deflateSync } from "node:zlib";
import { deriveLook, parseLook } from "../../frontend/src/game/people/look.ts";
import { FRAME_H, FRAME_W, Grid, paintFrame, writeFrame } from "../../frontend/src/game/people/painter.ts";
import { paletteFor } from "../../frontend/src/game/people/palette.ts";
import { poseAt } from "../../frontend/src/game/people/poses.ts";
import { MEDIA, ROOT } from "./stage.mjs";

const OUT = join(MEDIA, "residents");
const CAST = JSON.parse(readFileSync(join(ROOT, "scenarios", "nj11-2026", "cast.json"), "utf8"));

/** File name to resident. */
const FACES = {
  "carlos-restrepo": "carlos-restrepo",
  "maria-santos": "maria-santos",
  "miguel-hernandez": "miguel-hernandez",
  "rosa-chen": "rosa-chen",
  "jordan-williams": "jordan-williams",
  "vikram-iyer": "vikram-iyer",
  "jen-russo": 'jennifer-"jen"-russo',
  "mike-brennan": 'michael-"mike"-brennan',
  "frank-deluca": "frank-deluca",
};

/** Texels across a bust, and screen pixels per texel: the README shows them
 *  at half this size, four pixels to a texel. */
const BUST = 18;
const TEXEL = 8;

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc = (buf) => (buf.reduce((c, b) => crcTable[(c ^ b) & 255] ^ (c >>> 8), 0xffffffff) ^ 0xffffffff) >>> 0;

export function png(width, height, rgba) {
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type, "latin1"), data]);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(crc(body), body.length + 4);
    return out;
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width, 0);
  head.writeUInt32BE(height, 4);
  head.set([8, 6, 0, 0, 0], 8);
  const rows = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) Buffer.from(rgba.buffer, y * width * 4, width * 4).copy(rows, y * (width * 4 + 1) + 1);
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", head), chunk("IDAT", deflateSync(rows, { level: 9 })), chunk("IEND", Buffer.alloc(0)),
  ]);
}

function bust(look) {
  const grid = new Grid();
  paintFrame(grid, look, "down", poseAt("idle", 0, "down", look.elder));
  const cell = new Uint8ClampedArray(FRAME_W * FRAME_H * 4);
  writeFrame(grid, paletteFor(look), cell, FRAME_W, 0, 0);
  let crown = 0;
  while (crown < FRAME_H && !Array.from({ length: FRAME_W }, (_, x) => cell[(crown * FRAME_W + x) * 4 + 3]).some((a) => a > 24)) crown++;
  const top = Math.max(0, crown - 1);
  const left = Math.round((FRAME_W - BUST) / 2);
  const side = BUST * TEXEL;
  const out = new Uint8ClampedArray(side * side * 4);
  for (let y = 0; y < side; y++) {
    for (let x = 0; x < side; x++) {
      const from = ((top + Math.floor(y / TEXEL)) * FRAME_W + left + Math.floor(x / TEXEL)) * 4;
      out.set(cell.subarray(from, from + 4), (y * side + x) * 4);
    }
  }
  return png(side, side, out);
}

/** One resident of the NJ-11 cast in one pose, as the town draws them. */
export function figure(id, pose, frame, view, mirror = false) {
  const look = parseLook(CAST.looks[id]) ?? deriveLook(id);
  const grid = new Grid();
  paintFrame(grid, look, view, poseAt(pose, frame, view, look.elder));
  const cell = new Uint8ClampedArray(FRAME_W * FRAME_H * 4);
  writeFrame(grid, paletteFor(look), cell, FRAME_W, 0, 0);
  if (!mirror) return png(FRAME_W, FRAME_H, cell);
  const turned = new Uint8ClampedArray(cell.length);
  for (let i = 0; i < FRAME_W * FRAME_H; i++) {
    const x = i % FRAME_W;
    turned.set(cell.subarray(i * 4, i * 4 + 4), (i - x + FRAME_W - 1 - x) * 4);
  }
  return png(FRAME_W, FRAME_H, turned);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  mkdirSync(OUT, { recursive: true });
  for (const [file, id] of Object.entries(FACES)) {
    if (!CAST.looks[id]) throw new Error(`residents: ${id} is not in the cast`);
    writeFileSync(join(OUT, `${file}.png`), bust(parseLook(CAST.looks[id]) ?? deriveLook(id)));
  }
  console.log(`residents: ${Object.keys(FACES).length} faces in ${OUT}`);
}
