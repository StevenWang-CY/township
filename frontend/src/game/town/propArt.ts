/**
 * propArt — small things drawn as letters.
 *
 * Street furniture at the residents' own scale (16 px to the metre), kept as
 * text so the scene and the map-preview scripts draw exactly the same lamp.
 */
import type Phaser from "phaser";
import art from "./propArt.json";
import { canvasTexture } from "../canvasTexture";

interface Drawing { palette: Record<string, string>; rows: string[]; lit?: Record<string, string> }
const DRAWINGS = art as unknown as Record<string, Drawing>;

/** The drawing as a cut-out: a number to a row, a bit to a texel. */
export function propMask(name: string): { rows: number[]; width: number } {
  const { rows, palette } = DRAWINGS[name];
  return { width: rows[0].length, rows: rows.map((row) => [...row].reduce((bits, ch, x) => (palette[ch] ? bits | (1 << x) : bits), 0)) };
}

export function propTexture(scene: Phaser.Scene, name: string, lit = false): string {
  const key = `prop-${name}${lit ? "-lit" : ""}`;
  if (scene.textures.exists(key)) return key;
  const d = DRAWINGS[name];
  const canvas = d && canvasTexture(scene, key, d.rows[0].length, d.rows.length);
  if (!canvas) return "__MISSING";
  const colors = { ...d.palette, ...(lit ? d.lit : {}) };
  d.rows.forEach((row, y) => [...row].forEach((ch, x) => {
    if (!colors[ch]) return;
    canvas.context.fillStyle = colors[ch];
    canvas.context.fillRect(x, y, 1, 1);
  }));
  canvas.refresh();
  return key;
}
