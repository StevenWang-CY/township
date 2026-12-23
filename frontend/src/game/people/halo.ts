/**
 * halo — a stance, worn lightly.
 *
 * Every resident stands in a small ring of light in the colour of the option
 * they lean toward. The ring is a gauge: it closes around their feet as they
 * grow sure, and an undecided resident stands in a dotted, colourless one.
 * Drawn at the tiles' own texel size, in ten steps of confidence, so a
 * change of mind is something you can watch happen.
 */
import Phaser from "phaser";
import { PixelAtlas } from "./atlas";

export const HALO_W = 26;
export const HALO_H = 12;
export const HALO_STEPS = 10;

/** The ring's texels, ordered from the front centre outward on both sides. */
const RING: ReadonlyArray<{ x: number; y: number; at: number }> = (() => {
  const cx = (HALO_W - 1) / 2;
  const cy = (HALO_H - 1) / 2;
  const rx = 11.2;
  const ry = 4.6;
  const seen = new Map<string, { x: number; y: number; at: number }>();
  for (let i = 0; i < 720; i++) {
    // Zero at the front of the feet, one at the back.
    const a = (i / 720) * Math.PI * 2;
    const x = Math.round(cx + Math.sin(a) * rx);
    const y = Math.round(cy + Math.cos(a) * ry);
    const at = a <= Math.PI ? a / Math.PI : (Math.PI * 2 - a) / Math.PI;
    const key = `${x},${y}`;
    const known = seen.get(key);
    if (!known) seen.set(key, { x, y, at });
    else known.at = Math.min(known.at, at);
  }
  return [...seen.values()].sort((a, b) => a.at - b.at);
})();

export function haloStep(confidence: number): number {
  const c = Number.isFinite(confidence) ? Math.max(0, Math.min(100, confidence)) : 0;
  return Math.max(1, Math.round((c / 100) * HALO_STEPS));
}

/** The ring for a stance. `null` colour is undecided. */
export function haloFrame(scene: Phaser.Scene, color: string | null, step: number): Phaser.Textures.Frame {
  const key = color ? `halo-${color.replace("#", "").toLowerCase()}-${step}` : "halo-undecided";
  return PixelAtlas.of(scene).picture(key, HALO_W, HALO_H, (ctx) => {
    if (!color) {
      RING.forEach((p, i) => {
        if (i % 4 > 1) return;
        ctx.fillStyle = i % 8 < 2 ? "rgba(255, 249, 232, 0.92)" : "rgba(52, 40, 34, 0.55)";
        ctx.fillRect(p.x, p.y, 1, 1);
      });
      return;
    }
    const c = Phaser.Display.Color.HexStringToColor(color);
    const fill = step / HALO_STEPS;
    // A breath of colour on the ground, deeper with certainty.
    const cx = (HALO_W - 1) / 2;
    const cy = (HALO_H - 1) / 2;
    for (let y = 0; y < HALO_H; y++) {
      for (let x = 0; x < HALO_W; x++) {
        const d = ((x - cx) / 10.6) ** 2 + ((y - cy) / 4.2) ** 2;
        if (d >= 1) continue;
        ctx.fillStyle = `rgba(${c.red}, ${c.green}, ${c.blue}, ${(0.1 + 0.2 * fill) * (0.55 + 0.45 * d)})`;
        ctx.fillRect(x, y, 1, 1);
      }
    }
    RING.forEach((p, i) => {
      const closed = p.at <= fill;
      if (!closed && i % 3 !== 0) return;
      ctx.fillStyle = `rgba(${c.red}, ${c.green}, ${c.blue}, ${closed ? 0.95 : 0.4})`;
      ctx.fillRect(p.x, p.y, 1, 1);
    });
  });
}

/** Soft contact shadow: two flat tones, no dither. */
export function contactShadow(scene: Phaser.Scene): Phaser.Textures.Frame {
  return PixelAtlas.of(scene).picture("contact-shadow", 16, 6, (ctx) => {
    for (let y = 0; y < 6; y++) {
      for (let x = 0; x < 16; x++) {
        const d = ((x - 7.5) / 8) ** 2 + ((y - 2.5) / 3) ** 2;
        if (d >= 1) continue;
        ctx.fillStyle = `rgba(38, 24, 36, ${d < 0.45 ? 0.34 : 0.18})`;
        ctx.fillRect(x, y, 1, 1);
      }
    }
  });
}

/** "I voted": a paper sticker with a tick in the ballot's ink. */
export function votedSticker(scene: Phaser.Scene, color: string): Phaser.Textures.Frame {
  return PixelAtlas.of(scene).picture(`voted-${color.replace("#", "").toLowerCase()}`, 6, 5, (ctx) => {
    // Paper, not a badge: no outline, just the shade under its lower edge.
    ctx.fillStyle = "#b9a98c";
    ctx.fillRect(1, 1, 4, 4);
    ctx.fillStyle = "#fffaf0";
    ctx.fillRect(1, 0, 4, 4);
    ctx.fillRect(0, 1, 6, 2);
    ctx.fillStyle = color;
    for (const [x, y] of [[1, 1], [2, 2], [3, 1], [4, 0]]) ctx.fillRect(x, y, 1, 1);
  });
}

/** Marks that appear over someone's head: small, inked, one at a time. */
export type Mark = "surprise" | "anger" | "sweat" | "question" | "note";
const MARKS: Record<Mark, { color: string; light: string; rows: string[] }> = {
  surprise: { color: "#c98a2b", light: "#ffe3a3", rows: [".kkk.", ".klk.", ".kck.", ".kck.", ".kkk.", ".klk.", ".kkk."] },
  anger: { color: "#b5493a", light: "#eb9a80", rows: ["kk.kk.", "kck.ck", ".kk.kk", "kk.kk.", "kc.kck", ".kk.kk"] },
  sweat: { color: "#6a9ab8", light: "#d9eef5", rows: ["..k..", ".klk.", ".klk.", "klcck", "kccck", ".kkk."] },
  question: { color: "#5b6b86", light: "#dfe6f2", rows: [".kkk.", "klllk", "kkklk", ".klk.", ".kkk.", ".klk.", ".kkk."] },
  note: { color: "#8a6b45", light: "#fbf1da", rows: ["kkkkk", "klllk", "kcclk", "klllk", "kccck", "kkkkk"] },
};

export function markFrame(scene: Phaser.Scene, mark: Mark): Phaser.Textures.Frame {
  const m = MARKS[mark];
  return PixelAtlas.of(scene).picture(`mark-${mark}`, m.rows[0].length, m.rows.length, (ctx) => {
    m.rows.forEach((row, y) => [...row].forEach((ch, x) => {
      if (ch === ".") return;
      ctx.fillStyle = ch === "k" ? "#2a1f22" : ch === "l" ? m.light : m.color;
      ctx.fillRect(x, y, 1, 1);
    }));
  });
}
