/**
 * palette — the cast's paint box.
 *
 * Every material is a three-step ramp (shadow, base, light) whose shadows
 * lean cool and whose lights lean warm, the way the graded tile sheets do.
 * Skin runs eight deep. Cloth colours stay a step away from the saturated
 * hues scenarios use for stances, so what someone wears never reads as how
 * they vote.
 */
import type { ClothColor, HairColor, Look } from "./look.ts";

export type Ramp = readonly [shadow: string, base: string, light: string];

export const SKIN: readonly Ramp[] = [
  ["#d9a588", "#f3cfb3", "#fde4d0"],
  ["#c89172", "#ebbd99", "#f9d7b9"],
  ["#b67b59", "#dda67d", "#efc19b"],
  ["#9f6646", "#c98d62", "#dea87d"],
  ["#845236", "#ae754d", "#c68e65"],
  ["#6b3f29", "#8f5b3b", "#a9734f"],
  ["#532f20", "#774a32", "#96684e"],
  ["#3c2219", "#5d3a29", "#7b5945"],
];

export const HAIR: Readonly<Record<HairColor, Ramp>> = {
  black: ["#1d1822", "#2f2833", "#4d4552"],
  darkbrown: ["#2e1f1e", "#48322b", "#6b4c3e"],
  brown: ["#4a3024", "#6d4a34", "#92694a"],
  auburn: ["#5b2b22", "#84432e", "#ab6242"],
  red: ["#833c25", "#b15a31", "#d37e4b"],
  blond: ["#a27a41", "#cfa35d", "#e9c988"],
  grey: ["#67646b", "#908c8b", "#b8b3ad"],
  white: ["#a9a39f", "#d8d3c9", "#f4f0e6"],
};

export const CLOTH: Readonly<Record<ClothColor, Ramp>> = {
  cream: ["#c9b796", "#e9dcc0", "#f8f0dc"],
  white: ["#b9bcc0", "#e6e6e2", "#fbfaf4"],
  oat: ["#a8926c", "#cdb88f", "#e4d3b0"],
  sand: ["#99774f", "#c2a072", "#dbbf95"],
  khaki: ["#857552", "#ab9a71", "#c9ba92"],
  mustard: ["#97702a", "#c79a3f", "#e2bd64"],
  ochre: ["#865428", "#b0793a", "#cd9a57"],
  rust: ["#7d3a29", "#a85539", "#c97653"],
  brick: ["#6f2d2c", "#974543", "#b8665e"],
  maroon: ["#4d1f2b", "#6f3140", "#92505c"],
  berry: ["#642c4a", "#8f4468", "#b1698a"],
  rose: ["#9d5b63", "#c98389", "#e3aaaa"],
  blush: ["#b98084", "#dcaba9", "#f0cbc5"],
  coral: ["#a9594a", "#d8806a", "#edaa90"],
  plum: ["#4b2f4a", "#6d4869", "#8f688a"],
  lavender: ["#6f6690", "#968db4", "#b9b1d0"],
  slate: ["#434c5b", "#62707f", "#8595a1"],
  navy: ["#232c41", "#374560", "#566783"],
  denim: ["#34465f", "#4f6885", "#7089a4"],
  teal: ["#25504f", "#3d7572", "#619a93"],
  mint: ["#69937f", "#93bba3", "#b9d8c2"],
  sage: ["#66765a", "#8b9c79", "#afbd9b"],
  moss: ["#4a5a33", "#6b7e48", "#8f9f66"],
  forest: ["#263f33", "#3c5d49", "#5a7e65"],
  charcoal: ["#2c2a30", "#45434a", "#66636a"],
  stone: ["#777069", "#9e968c", "#c0b8ab"],
  brown: ["#4a3427", "#6e503b", "#927058"],
  black: ["#1c1a20", "#302d35", "#4b4750"],
  hivis: ["#b06a1e", "#e39a2d", "#f7c65b"],
};

/** The warm near-black every outline sinks toward (the tiles' own ink). */
const INK = "#241b20";

/** Material slots. A painted pixel is `slot * 4 + shade` (shade 1 shadow,
 *  2 base, 3 light; shade 0 is that slot's outline), and 0 is empty. */
export const SLOT = {
  skin: 1, hair: 2, top: 3, bottom: 4, shoe: 5, accent: 6, white: 7, eye: 8,
  bag: 9, wood: 10, hat: 11, lip: 12, under: 13, metal: 14, paper: 15, beard: 16,
} as const;
export type Slot = (typeof SLOT)[keyof typeof SLOT];

const rgb = (h: string): [number, number, number] => [
  parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16),
];

export function mix(a: string, b: string, t: number): string {
  const x = rgb(a);
  const y = rgb(b);
  return `#${x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, "0")).join("")}`;
}

/** RGBA lookup for one look: 256 entries indexed by the painted pixel value. */
export function paletteFor(look: Look): Uint8ClampedArray {
  const skin = SKIN[Math.max(0, Math.min(SKIN.length - 1, look.skin - 1))];
  const hair = HAIR[look.hairColor];
  const accent = CLOTH[look.accent];
  const hat = look.headwear === "hardhat" ? CLOTH.mustard
    : look.headwear === "chefhat" ? CLOTH.white
      : look.headwear === "sunhat" ? CLOTH.oat
        : accent;
  const pale = look.topColor === "white" || look.topColor === "cream";
  const ramps: Record<number, Ramp> = {
    [SLOT.skin]: skin,
    [SLOT.hair]: hair,
    [SLOT.top]: CLOTH[look.topColor],
    [SLOT.bottom]: CLOTH[look.bottomColor],
    [SLOT.shoe]: ["#2a2024", "#46363a", "#665252"],
    [SLOT.accent]: accent,
    [SLOT.white]: ["#c3bfb8", "#e8e4da", "#fbf8ef"],
    // The light step is the spark beside the iris, warmed by the skin so a
    // deep complexion keeps a gaze without a stare.
    [SLOT.eye]: ["#2a1c22", "#2a1c22", mix(skin[2], "#f4e6d2", 0.62)],
    [SLOT.bag]: CLOTH.ochre,
    [SLOT.wood]: CLOTH.brown,
    [SLOT.hat]: hat,
    // Cheek, open mouth, closed mouth: mixed from the skin so they suit it.
    [SLOT.lip]: [mix(skin[1], "#d9705f", 0.26), mix(skin[0], "#6b2430", 0.6), mix(skin[0], "#8a3b3a", 0.35)],
    [SLOT.under]: pale ? CLOTH.slate : CLOTH.white,
    [SLOT.metal]: ["#3a3338", "#5f5358", mix(skin[2], "#eef2f2", 0.7)],
    [SLOT.paper]: ["#b6ab95", "#ece3cf", "#fbf6e8"],
    [SLOT.beard]: look.facialHair === "whitebeard" ? HAIR.white : hair,
  };
  const out = new Uint8ClampedArray(256 * 4);
  for (const [key, ramp] of Object.entries(ramps)) {
    const base = Number(key) * 4;
    const steps = [mix(ramp[0], INK, 0.68), ramp[0], ramp[1], ramp[2]];
    steps.forEach((hexColor, shade) => {
      const [r, g, b] = rgb(hexColor);
      const k = (base + shade) * 4;
      out[k] = r;
      out[k + 1] = g;
      out[k + 2] = b;
      out[k + 3] = 255;
    });
  }
  return out;
}
