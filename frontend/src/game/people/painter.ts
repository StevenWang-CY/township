/**
 * painter — an original pixel cast, drawn in code.
 *
 * `paintFrame` draws one resident, in one pose, seen from one side, onto a
 * 24x36 grid at the SAME texel size as the 16 px tiles, so people and places
 * share a single pixel grid. Bodies are about 28 px tall: a person can walk
 * through a door here, sit on a bench, and stand under a street lamp.
 *
 * Figures are lit from the upper left, like the tile art. The silhouette is
 * outlined at the end by whatever material it borders, sunk into ink.
 *
 * Pure module: no Phaser, no DOM.
 */
import type { HairStyle, Look } from "./look.ts";
import { SLOT as S, type Slot } from "./palette.ts";
import type { Foot, Hand, Pose, View } from "./poses.ts";

export const FRAME_W = 24;
export const FRAME_H = 36;
/** Row just below the soles: the sprite's origin. */
export const FEET_Y = 34;
const MID = 12;

export class Grid {
  readonly px = new Uint8Array(FRAME_W * FRAME_H);

  clear(): void { this.px.fill(0); }

  get(x: number, y: number): number {
    return x < 0 || y < 0 || x >= FRAME_W || y >= FRAME_H ? 0 : this.px[y * FRAME_W + x];
  }

  /** A one-texel margin stays empty: that is where the outline lands. */
  set(x: number, y: number, slot: Slot, shade = 2): void {
    if (x < 1 || y < 1 || x >= FRAME_W - 1 || y >= FRAME_H - 1) return;
    this.px[y * FRAME_W + x] = slot * 4 + shade;
  }

  row(y: number, x0: number, x1: number, slot: Slot, shade = 2): void {
    for (let x = x0; x <= x1; x++) this.set(x, y, slot, shade);
  }

  /** A row lit from the upper left: light first texel, shadow last. */
  lit(y: number, x0: number, x1: number, slot: Slot, top = false): void {
    for (let x = x0; x <= x1; x++) this.set(x, y, slot, x === x1 ? 1 : top || x === x0 ? 3 : 2);
  }

  /** Push an already painted texel one step darker or lighter. */
  tone(x: number, y: number, step: -1 | 1): void {
    const v = this.get(x, y);
    if (!v) return;
    this.px[y * FRAME_W + x] = (v & ~3) | Math.max(1, Math.min(3, (v & 3) + step));
  }

  slotAt(x: number, y: number): number { return this.get(x, y) >> 2; }

  /** A two-texel brush along a line: sleeves and forearms. */
  limb(x0: number, y0: number, x1: number, y1: number, slot: Slot, dark: boolean): void {
    const n = Math.max(1, Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)));
    for (let i = 0; i <= n; i++) {
      const x = Math.round(x0 + ((x1 - x0) * i) / n);
      const y = Math.round(y0 + ((y1 - y0) * i) / n);
      this.set(x, y, slot, 2);
      this.set(x + 1, y, slot, dark ? 1 : 2);
    }
  }
}

/* ── Proportions ────────────────────────────────────────────── */

const SHORT_SLEEVE: ReadonlySet<Look["top"]> = new Set(["tee", "scrubs", "polo", "apron", "dress", "vest", "overalls"]);
const OPEN_FRONT: ReadonlySet<Look["top"]> = new Set(["cardigan", "blazer", "suit", "jacket", "coat", "vest"]);
const LONG_HEM: ReadonlySet<Look["top"]> = new Set(["coat", "kurta", "clerical"]);
const NO_BELT: ReadonlySet<Look["top"]> = new Set(["dress", "kurta", "coat", "apron", "clerical", "overalls", "scrubs"]);
const HANDS_FREE: ReadonlySet<Look["prop"]> = new Set(["none", "stethoscope", "backpack", "camera", "phone"]);

interface Body {
  cx: number;
  half: number;
  /** First leg row, first torso row, crown row. */
  hip: number;
  shoulder: number;
  crown: number;
  legs: number;
  hop: number;
  skirt: boolean;
  hem: number;
}

/** From the seat of a chair to the ground: the same for everyone. */
const SEAT = 6;
/** Rows a hat or a high bun stands above the crown. */
const PEAK: Partial<Record<Look["headwear"] | HairStyle, number>> = { chefhat: 3, turban: 2, bun: 2, updo: 2 };

function measure(look: Look, view: View, pose: Pose): Body {
  const legs = look.height === "short" ? 8 : look.height === "tall" ? 10 : 9;
  const torso = look.height === "tall" ? 9 : 8;
  let hop = pose.hop ?? 0;
  let hip = pose.sit ? FEET_Y - SEAT : FEET_Y - legs - hop;
  let shoulder = hip - torso + Math.round(pose.bob ?? 0);
  // A tall hat in a high jump: the jump gives way, never the hat.
  const top = shoulder - 11 + Math.round(pose.headY ?? 0);
  const over = 1 + (PEAK[look.headwear === "none" ? look.hair : look.headwear] ?? 1) - top;
  if (over > 0) {
    const down = Math.min(over, hop);
    hop -= down;
    hip += down;
    shoulder += over;
  }
  const broad = look.build === "broad";
  return {
    cx: MID + (view === "side" ? 0 : pose.sway ?? 0),
    half: view === "side" ? (broad ? 4 : 3) : broad ? 5 : 4,
    hip, shoulder, crown: shoulder - 11, legs, hop,
    skirt: look.bottom === "skirt" || look.bottom === "longskirt" || look.top === "dress",
    hem: LONG_HEM.has(look.top) ? 3 : 0,
  };
}

const REST: Hand = { x: 0, y: 7 };

export function paintFrame(g: Grid, look: Look, view: View, pose: Pose): void {
  g.clear();
  const b = measure(look, view, pose);
  if (view === "side") paintProfile(g, look, pose, b);
  else paintFacing(g, look, pose, b, view === "up");
}

/* ── Facing us, or walking away ─────────────────────────────── */

function legColumn(g: Grid, look: Look, x: number, w: number, y0: number, lift: number, len: number, bare: boolean, right: boolean): void {
  const sole = y0 + len - 1 - Math.round(lift);
  const cuff = look.bottom === "shorts" ? 3 : 1;
  for (let y = y0; y <= sole - 2; y++) {
    const slot = bare && y >= y0 + cuff ? S.skin : S.bottom;
    for (let i = 0; i < w; i++) g.set(x + i, y, slot, i === w - 1 ? 1 : !right && i === 0 ? 3 : 2);
  }
  for (let y = Math.max(y0, sole - 1); y <= sole; y++) {
    for (let i = 0; i < w; i++) g.set(x + i, y, S.shoe, y === sole ? 1 : i === 0 ? 3 : 2);
  }
}

function skirtFacing(g: Grid, look: Look, b: Body, L: number, R: number): void {
  const len = Math.min(look.bottom === "longskirt" ? 7 : look.top === "dress" ? 5 : 4, b.legs - 2);
  const slot = look.top === "dress" ? S.top : S.bottom;
  for (let i = 0; i < len; i++) {
    const flare = Math.min(1, (i + 1) >> 1) + (i > 4 ? 1 : 0);
    g.lit(b.hip + i, L - flare, R + flare, slot);
    if (i % 2 === 1) g.tone(b.cx - 1, b.hip + i, -1);
    if (i > 1) g.tone(b.cx + 2, b.hip + i, -1);
  }
}

function paintFacing(g: Grid, look: Look, pose: Pose, b: Body, back: boolean): void {
  const L = b.cx - b.half;
  const R = b.cx + b.half - 1;
  const w = look.build === "broad" ? 4 : 3;
  const gap = w === 3 ? 1 : 0;
  const bare = b.skirt || look.bottom === "shorts";
  const short = SHORT_SLEEVE.has(look.top);
  const left = pose.left ?? REST;
  const right = pose.right ?? REST;

  if (pose.sit) {
    // Seated: thighs foreshortened, shins hanging below.
    for (let y = b.hip; y < b.hip + 2; y++) {
      g.lit(y, MID - 4, MID - 1, S.bottom, y === b.hip);
      g.lit(y, MID, MID + 3, S.bottom, y === b.hip);
    }
    if (!back) {
      legColumn(g, look, MID - 4, 3, b.hip + 2, 0, 4, bare, false);
      legColumn(g, look, MID + 1, 3, b.hip + 2, 0, 4, bare, true);
    }
  } else {
    legColumn(g, look, MID - w - gap, w, b.hip, pose.near?.lift ?? 0, b.legs, bare, false);
    legColumn(g, look, MID + gap, w, b.hip, pose.far?.lift ?? 0, b.legs, bare, true);
    if (b.skirt) skirtFacing(g, look, b, L, R);
    else g.row(b.hip, MID - w, MID + w - 1, S.bottom, 2);
  }

  const arm = (side: -1 | 1, hand: Hand): Hand => {
    const sx = side < 0 ? L - 2 : R + 1;
    const sy = b.shoulder + 1;
    // A long reach on broad shoulders stops where the picture does.
    const hx = Math.max(1, Math.min(FRAME_W - 3, sx + hand.x));
    const hy = sy + hand.y;
    // Elbows bend outward, further out when the hand goes over the head.
    const raised = hand.y < 0;
    const bent = hand.y < 4;
    const ex = Math.round(raised ? sx + side * 2 : (sx + hx) / 2 + (bent ? side * 1.2 : 0));
    const ey = Math.round(raised ? sy + 1 : (sy + hy) / 2 + (bent ? 1.4 : 0));
    g.limb(sx, sy, ex, ey, S.top, side > 0);
    g.limb(ex, ey, hx, hy - 1, short ? S.skin : S.top, side > 0);
    g.set(hx, hy - 1, S.skin, 3);
    g.set(hx + 1, hy - 1, S.skin, 2);
    g.set(hx, hy, S.skin, 2);
    g.set(hx + 1, hy, S.skin, side > 0 ? 1 : 2);
    return { x: hx, y: hy };
  };

  const folded = pose.fold && !back;
  const chin = pose.chin && !back;
  if (folded) {
    g.limb(L - 2, b.shoulder + 1, L - 2, b.shoulder + 4, S.top, false);
    g.limb(R + 1, b.shoulder + 1, R + 1, b.shoulder + 4, S.top, true);
  } else if (chin) {
    arm(-1, { x: 1, y: 4 });
    g.limb(R + 1, b.shoulder + 1, R + 1, b.shoulder + 4, S.top, true);
  } else if (pose.fold || pose.chin) {
    arm(-1, { x: 1, y: 4 });
    arm(1, { x: -1, y: 4 });
  } else {
    if (!left.front || back) arm(-1, left);
    if (!right.front || back) arm(1, right);
  }

  for (let y = b.shoulder; y < b.hip + b.hem; y++) {
    const i = y - b.shoulder;
    const waist = look.build === "slim" && i > 2 && i < 7 ? 1 : 0;
    g.lit(y, L + (i === 0 ? 1 : 0), R - (i === 0 ? 1 : waist), S.top, i === 0);
  }
  if (back) garmentBack(g, look, b, L, R);
  else garmentFront(g, look, b, L, R);
  head(g, look, pose, b, back ? "up" : "down");

  if (folded) {
    const y = b.shoulder + 4;
    const sleeve = short ? S.skin : S.top;
    g.row(y, L - 1, R + 1, sleeve, 3);
    g.row(y + 1, L - 1, R + 1, sleeve, 2);
    g.row(y + 2, L, R, S.top, 1);
    g.set(L + 1, y, S.skin, 2);
    g.set(L + 2, y, S.skin, 2);
    g.set(R - 1, y + 1, S.skin, 1);
    g.set(R - 2, y + 1, S.skin, 2);
    for (let x = b.cx - 1; x <= b.cx + 1; x++) g.tone(x, y + 1, -1);
    return;
  }
  if (chin) {
    const y = b.shoulder + 4;
    const sleeve = short ? S.skin : S.top;
    g.row(y + 1, L - 1, R, sleeve, 2);
    g.row(y + 2, L, R, S.top, 1);
    g.set(R, y + 1, S.skin, 2);
    g.limb(R - 1, y, b.cx + 1, b.shoulder, sleeve, true);
    g.set(b.cx, b.shoulder - 1, S.skin, 3);
    g.set(b.cx + 1, b.shoulder - 1, S.skin, 2);
    g.set(b.cx + 2, b.shoulder - 1, S.skin, 1);
    return;
  }
  if (!back && left.front) arm(-1, left);
  const hand = !back && right.front ? arm(1, right) : null;
  // From behind, whatever they hold in front of them is out of sight.
  if (pose.hold) { if (!back) holdFacing(g, pose, b, hand); }
  else if (restingHands(pose)) carryFacing(g, look, b, { x: L - 2 + left.x, y: b.shoulder + 1 + left.y }, { x: R + 1 + right.x, y: b.shoulder + 1 + right.y });
}

/** Hands are only free to carry when nothing else is being done with them. */
function restingHands(p: Pose): boolean {
  return !p.sit && !p.fold && !p.chin && !p.hold && !p.hop && (p.walking || (!p.left && !p.right));
}

function garmentFront(g: Grid, look: Look, b: Body, L: number, R: number): void {
  const { cx, shoulder: y0 } = b;
  const y1 = b.hip - 1 + b.hem;
  g.set(cx - 1, y0, S.skin, 1);
  g.set(cx, y0, S.skin, 1);
  switch (look.top) {
    case "shirt": case "buttoned": case "polo": {
      g.set(cx - 2, y0, S.top, 3);
      g.set(cx + 1, y0, S.top, 3);
      const placket = look.top === "polo" ? y0 + 2 : y1;
      for (let y = y0 + 1; y <= placket; y++) g.set(cx - 1, y, S.top, y % 2 ? 1 : 2);
      if (look.top === "buttoned") g.set(cx + 2, y0 + 2, S.top, 1);
      break;
    }
    case "cardigan": case "jacket": case "vest": case "blazer": case "suit": case "coat":
      for (let y = y0; y <= y1; y++) {
        const wide = look.top !== "coat" && look.top !== "jacket" && y - y0 < 3 ? 1 : 0;
        const open = look.top === "blazer" || look.top === "suit" ? y - y0 < 5 : true;
        if (open) for (let x = cx - 1 - wide; x <= cx + wide; x++) g.set(x, y, S.under, x > cx ? 1 : 2);
        g.set(cx - 2 - wide, y, S.top, 3);
        g.set(cx + 1 + wide, y, S.top, 1);
      }
      g.set(cx - 1, y0, S.skin, 1);
      g.set(cx, y0, S.skin, 1);
      if (look.top === "suit") for (let y = y0 + 1; y <= y0 + 4; y++) g.set(cx - 1, y, S.accent, y === y0 + 1 ? 3 : 2);
      if (look.top === "coat") g.row(b.hip - 2, L, R, S.top, 1);
      break;
    case "hoodie":
      g.row(y0, cx - 3, cx + 2, S.top, 1);
      g.set(cx - 1, y0, S.under, 2);
      g.set(cx, y0, S.under, 1);
      g.set(cx - 2, y0 + 2, S.white, 2);
      g.set(cx + 1, y0 + 2, S.white, 2);
      g.row(y1 - 1, cx - 2, cx + 1, S.top, 1);
      break;
    case "sweater":
      g.row(y0, cx - 2, cx + 1, S.top, 1);
      for (let x = L; x <= R; x += 2) g.tone(x, y0 + 3, -1);
      g.row(y1, L, R, S.top, 1);
      break;
    case "scrubs":
      g.set(cx - 1, y0 + 1, S.skin, 1);
      g.set(cx, y0 + 1, S.skin, 1);
      g.set(cx + 1, y0 + 3, S.top, 1);
      g.set(cx + 2, y0 + 3, S.top, 1);
      break;
    case "apron":
      for (let y = y0 + 2; y <= y1 + 2; y++) g.lit(y, L + 1, R - 1, S.accent);
      for (const y of [y0, y0 + 1]) { g.set(L + 2, y, S.accent, 1); g.set(R - 2, y, S.accent, 1); }
      g.row(y0 + 5, cx - 2, cx + 1, S.accent, 1);
      break;
    case "overalls":
      for (let y = y0 + 3; y <= y1; y++) g.lit(y, L, R, S.bottom);
      for (let y = y0; y <= y0 + 3; y++) { g.set(L + 1, y, S.bottom, 2); g.set(R - 1, y, S.bottom, 1); }
      g.row(y0 + 5, cx - 1, cx, S.bottom, 1);
      break;
    case "hivis":
      g.row(y0 + 3, L, R, S.white, 3);
      for (let y = y0; y < y0 + 3; y++) { g.set(L + 1, y, S.white, 3); g.set(R - 1, y, S.white, 2); }
      break;
    case "clerical":
      g.set(cx - 1, y0, S.white, 3);
      g.set(cx, y0, S.white, 3);
      for (let y = y0 + 2; y <= y1; y += 2) g.set(cx - 1, y, S.top, 3);
      break;
    case "blouse": case "dress":
      g.set(cx - 2, y0, S.skin, 2);
      g.set(cx + 1, y0, S.skin, 1);
      g.set(cx - 1, y0 + 1, S.skin, 1);
      if (look.top === "dress") g.row(b.hip - 2, L, R, S.accent, 2);
      break;
    case "kurta":
      for (let y = y0 + 1; y <= y0 + 4; y++) g.set(cx - 1, y, S.accent, 2);
      break;
    case "uniform":
      g.set(cx - 2, y0, S.top, 3);
      g.set(cx + 1, y0, S.top, 3);
      g.set(cx + 2, y0 + 2, S.metal, 3);
      for (let y = y0 + 1; y <= y0 + 4; y++) g.set(cx - 1, y, S.shoe, 2);
      break;
    default: break;
  }
  if (!NO_BELT.has(look.top) && !b.skirt) g.row(b.hip, L + 1, R - 1, S.shoe, 2);
  if (look.prop === "stethoscope") {
    for (const y of [y0 + 1, y0 + 2]) { g.set(cx - 2, y, S.metal, 1); g.set(cx + 1, y, S.metal, 1); }
    g.set(cx + 1, y0 + 3, S.metal, 3);
  } else if (look.prop === "backpack") {
    for (let y = y0; y < y0 + 5; y++) { g.set(L + 1, y, S.bag, 2); g.set(R - 1, y, S.bag, 1); }
  } else if (look.prop === "camera") {
    g.set(L + 1, y0, S.wood, 1); g.set(L + 2, y0 + 1, S.wood, 1); g.set(R - 1, y0, S.wood, 1); g.set(R - 2, y0 + 1, S.wood, 1);
    g.row(y0 + 3, cx - 2, cx + 1, S.metal, 1);
    g.row(y0 + 4, cx - 2, cx + 1, S.metal, 1);
    g.set(cx, y0 + 4, S.white, 3);
  }
}

function garmentBack(g: Grid, look: Look, b: Body, L: number, R: number): void {
  const { cx, shoulder: y0 } = b;
  const y1 = b.hip - 1 + b.hem;
  switch (look.top) {
    case "hivis": g.row(y0 + 3, L, R, S.white, 3); break;
    case "apron":
      g.row(y0 + 5, L, R, S.accent, 1);
      g.row(y0 + 6, cx - 1, cx, S.accent, 2);
      g.set(cx - 2, y0 + 1, S.accent, 1);
      g.set(cx + 1, y0 + 1, S.accent, 1);
      break;
    case "overalls":
      for (let y = y0 + 4; y <= y1; y++) g.lit(y, L, R, S.bottom);
      for (let i = 0; i < 4; i++) { g.set(L + 1 + i, y0 + i, S.bottom, 1); g.set(R - 1 - i, y0 + i, S.bottom, 1); }
      break;
    case "hoodie":
      g.lit(y0, cx - 3, cx + 2, S.top);
      g.row(y0 + 1, cx - 3, cx + 2, S.top, 1);
      g.row(y0 + 2, cx - 2, cx + 1, S.top, 1);
      break;
    case "dress": g.row(b.hip - 2, L, R, S.accent, 2); break;
    default: break;
  }
  if (OPEN_FRONT.has(look.top)) for (let y = y1 - 2; y <= y1; y++) g.set(cx, y, S.top, 1);
  if (look.prop === "backpack") {
    for (let y = y0 + 1; y <= y0 + 6; y++) g.lit(y, cx - 3, cx + 2, S.bag, y === y0 + 1);
    g.row(y0 + 4, cx - 2, cx + 1, S.bag, 1);
  }
}

/* ── Heads ──────────────────────────────────────────────────── */

type Span = readonly [number, number] | null;
/** Hair as rows from the crown, x relative to the centre line. The window
 *  says where the face shows through. */
interface HairShape {
  front: readonly Span[];
  window: readonly Span[];
  side: readonly Span[];
  sideWindow: readonly Span[];
  back: readonly Span[];
}
const _: Span = null;

const SHORT: HairShape = {
  front: [[-3, 2], [-5, 4], [-6, 5], [-6, 5], [-6, 5], [-6, 5], [-6, 5]],
  window: [_, _, _, [-1, 1], [-4, 3], [-5, 4], [-5, 4]],
  side: [[-3, 2], [-5, 4], [-6, 5], [-6, 5], [-6, 4], [-6, 2], [-6, 0], [-5, -1], [-5, -3]],
  sideWindow: [_, _, _, [2, 4], [1, 4], [0, 4], [-1, 4]],
  back: [[-3, 2], [-5, 4], [-6, 5], [-6, 5], [-6, 5], [-6, 5], [-6, 5], [-5, 4], [-4, 3]],
};
const CROP: HairShape = {
  front: [_, [-4, 3], [-5, 4], [-6, 5], [-6, 5], [-6, 5]],
  window: [_, _, _, [-4, 3], [-5, 4], [-5, 4]],
  side: [_, [-4, 3], [-5, 4], [-6, 4], [-6, 1], [-6, 0], [-5, -1], [-5, -3]],
  sideWindow: [_, _, _, [1, 4], [0, 4], [-1, 4]],
  back: [_, [-4, 3], [-5, 4], [-6, 5], [-6, 5], [-6, 5], [-5, 4], [-5, 4]],
};
const LONG: HairShape = {
  front: [[-3, 2], [-5, 4], [-6, 5], [-7, 6], [-7, 6], [-7, 6], [-7, 6], [-7, 6], [-7, 6], [-7, 6], [-7, 6], [-7, 6]],
  window: [_, _, _, [0, 1], [-3, 3], [-5, 4], [-5, 4], [-5, 4], [-5, 4], [-4, 3], [-4, 3], [-4, 3]],
  side: [[-3, 2], [-5, 4], [-6, 5], [-7, 5], [-7, 4], [-7, 3], [-7, 1], [-7, 1], [-7, 0], [-7, 0], [-7, 0], [-7, -1]],
  sideWindow: [_, _, _, [3, 4], [2, 4], [1, 4], [0, 4], [0, 4], [0, 4], [0, 3], [1, 2]],
  back: [[-3, 2], [-5, 4], [-6, 5], [-7, 6], [-7, 6], [-7, 6], [-7, 6], [-7, 6], [-7, 6], [-7, 6], [-7, 6], [-6, 5]],
};
const SWEPT: HairShape = {
  front: [[-3, 2], [-5, 4], [-6, 5], [-6, 5], [-6, 5], [-6, 5], [-6, 5], [-6, 5], [-6, -6]],
  window: [_, _, _, [1, 3], [-2, 4], [-4, 4], [-5, 4], [-5, 4]],
  side: [[-3, 2], [-5, 4], [-6, 5], [-6, 5], [-6, 4], [-6, 2], [-6, 0], [-6, -1], [-5, -3]],
  sideWindow: [_, _, _, [4, 4], [3, 4], [1, 4], [0, 4]],
  back: [[-3, 2], [-5, 4], [-6, 5], [-6, 5], [-6, 5], [-6, 5], [-6, 5], [-6, 5], [-5, 4]],
};
const PULLED: HairShape = {
  front: [[-3, 2], [-5, 4], [-6, 5], [-6, 5], [-6, 5], [-6, 5], [-6, 5]],
  window: [_, _, _, [-2, 1], [-4, 3], [-5, 4], [-5, 4]],
  side: [[-3, 2], [-5, 4], [-6, 5], [-6, 4], [-6, 3], [-6, 1], [-6, 0], [-6, -1], [-5, -3]],
  sideWindow: [_, _, _, [2, 4], [1, 4], [0, 4], [0, 4]],
  back: [[-3, 2], [-5, 4], [-6, 5], [-6, 5], [-6, 5], [-6, 5], [-6, 5], [-6, 5], [-5, 4]],
};
const NONE: HairShape = { front: [], window: [], side: [], sideWindow: [], back: [] };

const HAIR_SHAPES: Readonly<Record<HairStyle, HairShape>> = {
  short: SHORT,
  crop: CROP,
  buzz: CROP,
  long: LONG,
  locs: LONG,
  ponytail: SWEPT,
  bun: PULLED,
  updo: PULLED,
  braids: PULLED,
  bald: NONE,
  curly: {
    front: [[-4, 3], [-6, 5], [-7, 6], [-7, 6], [-7, 6], [-7, 6], [-7, 6], [-7, 6]],
    window: [_, _, _, [-2, 0], [-4, 3], [-5, 4], [-5, 4], [-5, 4]],
    side: [[-4, 2], [-6, 4], [-7, 5], [-7, 5], [-7, 4], [-7, 2], [-7, 1], [-7, 0], [-6, -1]],
    sideWindow: [_, _, _, [3, 4], [1, 4], [0, 4], [0, 4], [0, 4]],
    back: [[-4, 3], [-6, 5], [-7, 6], [-7, 6], [-7, 6], [-7, 6], [-7, 6], [-7, 6], [-6, 5]],
  },
  afro: {
    front: [[-5, 4], [-7, 6], [-8, 7], [-8, 7], [-8, 7], [-8, 7], [-8, 7], [-7, 6]],
    window: [_, _, _, _, [-4, 3], [-5, 4], [-5, 4], [-5, 4]],
    side: [[-5, 3], [-7, 5], [-8, 6], [-8, 6], [-8, 4], [-8, 2], [-8, 1], [-7, 0], [-6, -1]],
    sideWindow: [_, _, _, _, [1, 4], [0, 4], [0, 4], [0, 4]],
    back: [[-5, 4], [-7, 6], [-8, 7], [-8, 7], [-8, 7], [-8, 7], [-8, 7], [-7, 6], [-6, 5]],
  },
  wavy: {
    front: [[-3, 2], [-6, 5], [-7, 6], [-7, 6], [-7, 6], [-7, 6], [-8, 7], [-7, 6], [-8, 7], [-7, 6], [-7, 6]],
    window: [_, _, _, [-2, -1], [-4, 3], [-5, 4], [-5, 4], [-5, 4], [-5, 4], [-4, 3], [-4, 3]],
    side: [[-3, 2], [-6, 4], [-7, 5], [-7, 5], [-7, 4], [-7, 2], [-8, 1], [-7, 1], [-8, 0], [-7, 0], [-7, 0]],
    sideWindow: [_, _, _, [3, 4], [1, 4], [0, 4], [0, 4], [0, 4], [0, 4], [0, 3], [1, 2]],
    back: [[-3, 2], [-6, 5], [-7, 6], [-7, 6], [-7, 6], [-7, 6], [-8, 7], [-7, 6], [-8, 7], [-7, 6], [-6, 5]],
  },
  bob: {
    front: [[-3, 2], [-5, 4], [-6, 5], [-7, 6], [-7, 6], [-7, 6], [-7, 6], [-7, 6], [-7, 6], [-7, 6], [-6, 5]],
    window: [_, _, _, _, [-3, 3], [-4, 4], [-5, 4], [-5, 4], [-5, 4], [-4, 3], [-3, 2]],
    side: [[-3, 2], [-5, 4], [-6, 5], [-7, 5], [-7, 5], [-7, 3], [-7, 2], [-7, 2], [-7, 1], [-7, 1], [-6, 0]],
    sideWindow: [_, _, _, _, [3, 4], [2, 4], [1, 4], [1, 4], [1, 4], [1, 3], [1, 2]],
    back: [[-3, 2], [-5, 4], [-6, 5], [-7, 6], [-7, 6], [-7, 6], [-7, 6], [-7, 6], [-7, 6], [-7, 6], [-6, 5]],
  },
  balding: {
    front: [_, _, _, _, [-6, 5], [-6, 5], [-6, 5], [-6, 5]],
    window: [_, _, _, _, [-5, 4], [-5, 4], [-5, 4], [-5, 4]],
    side: [_, _, _, _, [-6, -1], [-6, 0], [-6, 0], [-6, -1], [-5, -3]],
    sideWindow: [],
    back: [_, _, _, [-5, 4], [-6, 5], [-6, 5], [-6, 5], [-6, 5], [-5, 4]],
  },
};

const SKULL_FACING: readonly Span[] = [_, [-3, 2], [-4, 3], [-5, 4], [-5, 4], [-5, 4], [-5, 4], [-5, 4], [-5, 4], [-4, 3], [-3, 2]];
const SKULL_SIDE: readonly Span[] = [_, [-3, 2], [-5, 3], [-5, 4], [-5, 4], [-5, 4], [-5, 4], [-5, 4], [-4, 4], [-3, 4], [-2, 3]];
/** Hats that cover every hair. */
const COVERS: ReadonlySet<Look["headwear"]> = new Set(["turban", "headscarf"]);

function head(g: Grid, look: Look, pose: Pose, b: Body, view: View): void {
  const side = view === "side";
  const hx = b.cx + Math.round(pose.headX ?? 0) + (look.elder && side ? 1 : 0);
  const top = b.crown + Math.round(pose.headY ?? 0);
  const covered = COVERS.has(look.headwear);
  const style: HairStyle = covered ? "bald" : look.hair;
  const shape = HAIR_SHAPES[style];
  const rows = view === "up" ? shape.back : side ? shape.side : shape.front;
  const window = view === "up" ? [] : side ? shape.sideWindow : shape.window;

  (side ? SKULL_SIDE : SKULL_FACING).forEach((sp, i) => {
    if (sp) g.lit(top + i, hx + sp[0], hx + sp[1], S.skin, i < 3);
  });
  if (view === "up") g.row(top + 10, hx - 3, hx + 2, S.skin, 1);

  if (style === "bun" && look.headwear === "none") knot(g, side ? hx - 7 : hx - 2, side ? top + 2 : top - 2);
  if (style === "updo" && look.headwear === "none") {
    g.lit(top - 2, hx - 2, hx + 1, S.hair, true);
    g.lit(top - 1, hx - 3, hx + 2, S.hair);
  }
  rows.forEach((sp, i) => {
    if (!sp) return;
    const face = window[i];
    const last = i === rows.length - 1;
    for (let x = sp[0]; x <= sp[1]; x++) {
      if (face && x >= face[0] && x <= face[1]) continue;
      let shade = 2;
      if (i === 1 && x > sp[0] && x < sp[1] - 1) shade = 3;
      if (i === 2 && x > sp[0] + 1 && x < 0) shade = 3;
      if (x === sp[1] || last || (face && i > 4 && x === face[1] + 1)) shade = 1;
      g.set(hx + x, top + i, S.hair, shade);
    }
  });
  texture(g, style, hx, top);
  if (style === "ponytail") tail(g, hx, top, view);
  if (style === "braids") braids(g, hx, top, view);
  if (view !== "up") face(g, look, pose, hx, top + 6, side);
  headwear(g, look, hx, top, view);
}

function texture(g: Grid, style: HairStyle, hx: number, top: number): void {
  const each = (from: number, to: number, fn: (x: number, y: number) => void) => {
    for (let y = from; y < to; y++) for (let x = -8; x < 8; x++) if (g.slotAt(hx + x, top + y) === S.hair) fn(x, y);
  };
  if (style === "curly" || style === "afro") {
    each(0, 9, (x, y) => { if ((((x * 3 + y * 5) % 7) + 7) % 7 === 0) g.tone(hx + x, top + y, (x + y) & 1 ? 1 : -1); });
  } else if (style === "locs") {
    each(2, 13, (x, y) => { if (x & 1) g.tone(hx + x, top + y, -1); });
  } else if (style === "buzz") {
    each(0, 9, (x, y) => { if (((x + y) & 1) === 0) g.set(hx + x, top + y, S.hair, 3); });
  }
}

function knot(g: Grid, x: number, y: number): void {
  g.lit(y, x, x + 3, S.hair, true);
  g.lit(y + 1, x, x + 3, S.hair);
  g.lit(y + 2, x, x + 3, S.hair);
}

function tail(g: Grid, hx: number, top: number, view: View): void {
  if (view === "side") {
    for (let i = 0; i < 9; i++) {
      const out = i > 1 && i < 6 ? 1 : 0;
      g.set(hx - 7 - out, top + 3 + i, S.hair, 2);
      g.set(hx - 6 - out, top + 3 + i, S.hair, 1);
    }
  } else if (view === "up") {
    for (let i = 0; i < 11; i++) { const taper = i > 8 ? 1 : 0; g.lit(top + 3 + i, hx - 2 + taper, hx + 1 - taper, S.hair); }
    g.row(top + 3, hx - 2, hx + 1, S.accent, 2);
  } else {
    for (let i = 0; i < 8; i++) {
      g.set(hx + 6, top + 5 + i, S.hair, i < 6 ? 2 : 1);
      if (i > 0 && i < 6) g.set(hx + 7, top + 5 + i, S.hair, 1);
    }
  }
}

function braids(g: Grid, hx: number, top: number, view: View): void {
  const plait = (x: number, from: number, len: number) => {
    for (let i = 0; i < len; i++) {
      g.set(x, top + from + i, S.hair, i & 1 ? 1 : 3);
      g.set(x + 1, top + from + i, S.hair, i & 1 ? 2 : 1);
    }
    g.set(x, top + from + len, S.accent, 2);
    g.set(x + 1, top + from + len, S.accent, 1);
  };
  if (view === "side") plait(hx - 5, 6, 8);
  else { plait(hx - 7, 6, 8); plait(hx + 5, 6, 8); }
}

/** `ey` is the upper row of the eyes. */
function face(g: Grid, look: Look, pose: Pose, hx: number, ey: number, side: boolean): void {
  const eyes = pose.eyes ?? "open";
  const deep = look.skin >= 5;
  const brow = (x: number, inward: number) => {
    if (!pose.brow) return;
    const lift = pose.brow === "worry" ? -1 : 0;
    g.set(x, ey - 1, S.hair, 1);
    g.set(x + inward, ey - 1 + lift, S.hair, 1);
  };
  const eye = (x: number, outward: number) => {
    if (eyes === "closed") g.set(x, ey + 1, S.eye, 1);
    else if (eyes === "down") { g.set(x, ey + 1, S.eye, 1); g.set(x, ey, S.skin, 1); }
    else if (eyes === "up") { g.set(x, ey - 1, S.eye, 1); g.set(x, ey, S.eye, 1); }
    else {
      g.set(x, ey, S.eye, 1);
      g.set(x, ey + 1, S.eye, 1);
      if (deep) g.set(x + outward, ey, S.eye, 3);
    }
  };
  if (side) {
    eye(hx + 3, -1);
    brow(hx + 3, 1);
    g.set(hx + 5, ey + 1, S.skin, 2);
    g.set(hx - 1, ey + 1, S.skin, 1);
    g.set(hx + 2, ey + 2, S.lip, 1);
    if (pose.mouth === "open") { g.set(hx + 3, ey + 3, S.lip, 2); g.set(hx + 4, ey + 3, S.lip, 2); }
    else g.set(hx + 4, ey + 3, S.lip, 3);
    beard(g, look, hx, ey, true);
    if (look.eyewear) {
      g.row(ey - 1, hx, hx + 4, S.metal, 2);
      g.set(hx + 2, ey, S.metal, 3);
      g.set(hx + 4, ey, S.metal, 2);
      g.set(hx + 4, ey + 1, S.metal, 2);
    }
    return;
  }
  eye(hx - 3, -1);
  eye(hx + 2, 1);
  brow(hx - 3, 1);
  brow(hx + 2, -1);
  g.set(hx - 4, ey + 2, S.lip, 1);
  g.set(hx + 3, ey + 2, S.lip, 1);
  g.set(hx, ey + 2, S.skin, 1);
  const shade = pose.mouth === "open" ? 2 : 3;
  g.set(hx - 1, ey + 3, S.lip, shade);
  g.set(hx, ey + 3, S.lip, shade);
  if (pose.mouth === "smile") { g.set(hx - 2, ey + 2, S.lip, 3); g.set(hx + 1, ey + 2, S.lip, 3); }
  beard(g, look, hx, ey, false);
  if (look.eyewear) {
    // Wire frames: a brow line, a glint either side, a bridge.
    for (const x0 of [hx - 4, hx + 1]) {
      g.row(ey - 1, x0, x0 + 2, S.metal, 2);
      for (const y of [ey, ey + 1]) { g.set(x0, y, S.metal, 3); g.set(x0 + 2, y, S.metal, 3); }
    }
    g.row(ey, hx - 1, hx, S.metal, 2);
  }
}

function beard(g: Grid, look: Look, hx: number, ey: number, side: boolean): void {
  const kind = look.facialHair;
  if (kind === "none") return;
  if (kind === "mustache") {
    if (side) { g.set(hx + 3, ey + 2, S.beard, 2); g.set(hx + 4, ey + 2, S.beard, 1); }
    else g.row(ey + 2, hx - 2, hx + 1, S.beard, 2);
    return;
  }
  if (kind === "stubble") {
    if (side) { g.set(hx + 1, ey + 3, S.skin, 1); g.set(hx + 2, ey + 4, S.skin, 1); g.set(hx + 3, ey + 4, S.skin, 1); }
    else { g.row(ey + 4, hx - 3, hx + 2, S.skin, 1); g.set(hx - 4, ey + 3, S.skin, 1); g.set(hx + 3, ey + 3, S.skin, 1); }
    return;
  }
  if (side) {
    g.row(ey + 2, hx + 3, hx + 4, S.beard, 2);
    g.row(ey + 2, hx - 1, hx, S.beard, 1);
    g.row(ey + 3, hx - 1, hx + 2, S.beard, 2);
    g.row(ey + 4, hx - 1, hx + 4, S.beard, 2);
    g.row(ey + 5, hx + 1, hx + 3, S.beard, 1);
    return;
  }
  // Moustache, jaw line, then a full row and a shaded tip below the lip.
  g.row(ey + 2, hx - 2, hx + 1, S.beard, 2);
  for (const x of [-5, 4]) g.set(hx + x, ey + 2, S.beard, 1);
  g.row(ey + 3, hx - 5, hx - 2, S.beard, 2);
  g.row(ey + 3, hx + 1, hx + 4, S.beard, 2);
  g.row(ey + 4, hx - 4, hx + 3, S.beard, 2);
  g.row(ey + 5, hx - 2, hx + 1, S.beard, 1);
}

function headwear(g: Grid, look: Look, hx: number, top: number, view: View): void {
  const H = S.hat;
  const dome = (rows: readonly Span[], from = 0) => rows.forEach((sp, i) => {
    if (sp) g.lit(top + from + i, hx + sp[0], hx + sp[1], H, i < 2);
  });
  const side = view === "side";
  switch (look.headwear) {
    case "none": return;
    case "cap":
      dome([[-3, 2], [-5, 4], [-6, 5], [-6, 5]]);
      if (view === "down") { g.row(top + 4, hx - 5, hx + 4, H, 1); g.row(top + 5, hx - 4, hx + 3, H, 1); }
      else if (side) { g.row(top + 4, hx - 6, hx + 8, H, 1); g.row(top + 3, hx + 5, hx + 7, H, 2); }
      else g.row(top + 4, hx - 6, hx + 5, H, 1);
      return;
    case "flatcap":
      dome([_, [-5, 3], [-7, 5], [-7, 5]]);
      g.row(top + 4, hx - 6, hx + (side ? 7 : 5), H, 1);
      return;
    case "visor":
      g.row(top + 3, hx - 6, hx + 5, H, 2);
      if (view !== "up") g.row(top + 4, hx - 5, hx + (side ? 8 : 4), H, 1);
      return;
    case "beanie":
      dome([[-3, 2], [-5, 4], [-6, 5], [-6, 5]]);
      g.row(top + 4, hx - 6, hx + 5, H, 1);
      g.row(top - 1, hx - 1, hx, H, 3);
      return;
    case "sunhat":
      dome([[-3, 2], [-5, 4], [-5, 4]], -1);
      g.row(top + 2, hx - 6, hx + 5, S.accent, 2);
      g.lit(top + 3, hx - 9, hx + 8, H, true);
      g.row(top + 4, hx - 7, hx + 6, H, 1);
      return;
    case "hardhat":
      dome([[-4, 3], [-6, 5], [-6, 5]]);
      g.row(top + 3, hx - 7, hx + (side ? 8 : 6), H, 3);
      g.row(top + 4, hx - 6, hx + 5, H, 1);
      g.row(top - 1, hx - 1, hx, H, 3);
      return;
    case "chefhat":
      for (let i = -3; i <= 1; i++) { const cut = i === -3 ? 1 : 0; g.lit(top + i, hx - 6 + cut, hx + 5 - cut, H, i < -1); }
      g.lit(top + 2, hx - 5, hx + 4, H);
      g.row(top + 3, hx - 5, hx + 4, H, 1);
      return;
    case "kippah":
      if (view === "up") dome([[-3, 2], [-4, 3], [-4, 3], [-3, 2]]);
      else if (side) { g.row(top, hx - 4, hx + 1, H, 2); g.row(top + 1, hx - 5, hx, H, 1); }
      else g.row(top, hx - 3, hx + 2, H, 2);
      return;
    case "turban":
      dome([[-3, 2], [-5, 4], [-6, 5], [-7, 6], [-7, 6], [-6, 5]], -2);
      if (view === "down") {
        // Folds climb from each temple and cross at the brow.
        for (let i = 0; i < 5; i++) { g.set(hx - 6 + i, top + 2 - i, H, 1); g.set(hx + 5 - i, top + 2 - i, H, 1); }
        for (let i = 0; i < 3; i++) { g.set(hx - 4 + i, top + 3 - i, H, 1); g.set(hx + 3 - i, top + 3 - i, H, 1); }
        g.set(hx - 1, top + 3, S.skin, 2);
        g.set(hx, top + 3, S.skin, 1);
      } else {
        for (let k = 0; k < 3; k++) for (let i = 0; i < 5; i++) {
          const x = hx - 6 + k * 4 + i;
          const y = top + 3 - Math.round(i * 0.8);
          if (g.slotAt(x, y) === H) g.set(x, y, H, 1);
        }
        g.row(top + 4, hx - 6, hx + (view === "up" ? 5 : 1), H, 1);
      }
      return;
    case "headscarf": {
      const rows: readonly Span[] = [[-3, 2], [-5, 4], [-6, 5], [-6, 5], [-7, 6], [-7, 6], [-7, 6], [-7, 6], [-7, 6], [-7, 6], [-6, 5], [-6, 5], [-5, 4]];
      rows.forEach((sp, i) => {
        if (!sp) return;
        for (let x = sp[0]; x <= sp[1]; x++) {
          const inFace = i >= 4 && i <= 9 && (view === "down" ? x >= -4 && x <= 3 && !(i === 9 && (x < -2 || x > 1)) : side && x >= 1);
          if (inFace || (side && x > 4)) continue;
          g.set(hx + x, top + i, H, x === sp[1] ? 1 : i < 3 && x < 1 ? 3 : 2);
        }
      });
      return;
    }
  }
}

/* ── In profile (facing right) ──────────────────────────────── */

function paintProfile(g: Grid, look: Look, pose: Pose, b: Body): void {
  const L = b.cx - b.half;
  const R = b.cx + b.half - 1;
  const bare = b.skirt || look.bottom === "shorts";
  const short = SHORT_SLEEVE.has(look.top);

  const leg = (foot: Foot, near: boolean) => {
    const hx = b.cx - 2;
    if (pose.sit) {
      for (let x = 0; x < 5; x++) {
        g.set(hx + 1 + x, b.hip, S.bottom, near ? 3 : 1);
        g.set(hx + 1 + x, b.hip + 1, S.bottom, near ? 2 : 1);
        g.set(hx + 1 + x, b.hip + 2, S.bottom, 1);
      }
      for (let y = b.hip + 3; y <= FEET_Y - 3; y++) {
        for (let k = 0; k < 3; k++) g.set(hx + 3 + k, y, bare ? S.skin : S.bottom, k === 2 || !near ? 1 : 2);
      }
      for (let k = 0; k < 5; k++) { g.set(hx + 3 + k, FEET_Y - 2, S.shoe, 2); g.set(hx + 3 + k, FEET_Y - 1, S.shoe, 1); }
      return;
    }
    const fy = FEET_Y - 1 - Math.round(foot.lift) - b.hop;
    const fx = hx + Math.round(foot.x);
    const n = Math.max(1, fy - 2 - b.hip);
    const knee = foot.lift > 0.5 ? 1.6 : foot.x > 2 ? 0.5 : 0;
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const x = Math.round(hx + (fx - hx) * t + Math.sin(Math.PI * t) * knee);
      const slot = bare && i > (look.bottom === "shorts" ? 3 : 1) ? S.skin : S.bottom;
      for (let k = 0; k < 3; k++) g.set(x + k, b.hip + i, slot, near ? (k === 2 ? 1 : k === 0 ? 3 : 2) : 1);
    }
    const heel = foot.x < -3 && foot.lift > 0.2 ? 1 : 0;
    for (let k = 0; k < 4; k++) { g.set(fx + k, fy - 1, S.shoe, near ? 2 : 1); g.set(fx + k + heel, fy, S.shoe, 1); }
    g.set(fx + 4, fy, S.shoe, 1);
  };

  const arm = (hand: Hand, near: boolean): Hand => {
    const sx = b.cx - 1;
    const sy = b.shoulder + 1;
    const hx = sx + Math.round(hand.x);
    const hy = sy + Math.round(hand.y);
    const bent = hand.y < 5;
    const ex = Math.round((sx + hx) / 2 - (bent ? 1 : 0));
    const ey = Math.round((sy + hy) / 2 + (bent ? 1.5 : 0));
    const stroke = (x0: number, y0: number, x1: number, y1: number, slot: Slot) => {
      const n = Math.max(1, Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)));
      for (let i = 0; i <= n; i++) {
        const x = Math.round(x0 + ((x1 - x0) * i) / n);
        const y = Math.round(y0 + ((y1 - y0) * i) / n);
        g.set(x, y, slot, near ? 3 : 1);
        g.set(x + 1, y, slot, 1);
      }
    };
    stroke(sx, sy, ex, ey, S.top);
    stroke(ex, ey, hx, hy - 1, short ? S.skin : S.top);
    g.set(hx, hy - 1, S.skin, near ? 3 : 1);
    g.set(hx + 1, hy - 1, S.skin, near ? 2 : 1);
    g.set(hx, hy, S.skin, near ? 2 : 1);
    g.set(hx + 1, hy, S.skin, near ? 2 : 1);
    return { x: hx, y: hy };
  };

  // Facing sideways, a gesture made with either hand goes forward, and a hand
  // brought across the body comes to rest on the chest.
  const forward = (h: Hand | undefined): Hand => {
    if (!h) return REST;
    if (!pose.hold && Math.abs(h.x) >= 5) return { x: 3, y: h.y };
    return { x: Math.abs(h.x) + (h.y < 5 ? 2 : 0), y: h.y };
  };
  let near = pose.walking ? (pose.left as Hand) : forward(pose.right);
  let far = pose.walking ? (pose.right as Hand) : forward(pose.left);
  if (pose.fold) { near = { x: 3, y: 4 }; far = { x: 4, y: 3 }; }
  if (pose.chin) { near = { x: 4, y: -1 }; far = { x: 4, y: 4 }; }

  arm(far, false);
  leg(pose.far ?? { x: -0.6, lift: 0 }, false);
  leg(pose.near ?? { x: 0.6, lift: 0 }, true);
  if (b.skirt && !pose.sit) {
    const len = Math.min(look.bottom === "longskirt" ? 7 : look.top === "dress" ? 5 : 4, b.legs - 2);
    const slot = look.top === "dress" ? S.top : S.bottom;
    const sway = Math.round((pose.near?.x ?? 0) / 4);
    for (let i = 0; i < len; i++) {
      const flare = Math.min(2, (i + 1) >> 1);
      g.lit(b.hip + i, L - flare + (i > 2 ? Math.min(0, sway) : 0), R + flare + (i > 2 ? Math.max(0, sway) : 0), slot);
    }
  }
  const y0 = b.shoulder;
  for (let y = y0; y < b.hip + b.hem; y++) { const cut = y === y0 ? 1 : 0; g.lit(y, L + cut, R - cut, S.top, y === y0); }
  if (OPEN_FRONT.has(look.top)) for (let y = y0 + 1; y < b.hip + b.hem; y++) g.set(R, y, S.under, 1);
  if (look.top === "apron") for (let y = y0 + 2; y <= b.hip + 1; y++) { g.set(R - 1, y, S.accent, 2); g.set(R, y, S.accent, 1); }
  if (look.top === "hivis") g.row(y0 + 3, L, R, S.white, 3);
  if (look.top === "overalls") for (let y = y0 + 4; y < b.hip; y++) g.lit(y, L, R, S.bottom);
  if (look.top === "hoodie") { g.set(L - 1, y0, S.top, 2); g.set(L - 1, y0 + 1, S.top, 1); }
  if (look.top === "dress") g.row(b.hip - 2, L, R, S.accent, 2);
  if (look.prop === "backpack") {
    for (let y = y0 + 1; y <= y0 + 6; y++) {
      g.set(L - 1, y, S.bag, 2);
      g.set(L - 2, y, S.bag, y === y0 + 1 ? 3 : 2);
      g.set(L - 3, y, S.bag, 1);
    }
  }
  head(g, look, pose, b, "side");
  const hand = arm(near, true);
  if (pose.hold === "paper" || pose.hold === "book") {
    for (let i = 0; i < 6; i++) g.row(y0 + 1 + i, b.cx + 4, b.cx + 6, S.paper, i % 2 ? 1 : 3);
  } else if (pose.hold === "phone") {
    g.row(hand.y - 2, hand.x + 1, hand.x + 2, S.metal, 1);
    g.set(hand.x + 1, hand.y - 3, S.metal, 3);
  } else if (pose.hold === "ballot") {
    // On edge, the way it goes into a slot.
    for (let i = 0; i < 4; i++) g.row(hand.y - 2 + i, hand.x + 2, hand.x + 4, S.paper, i === 0 ? 3 : 2);
  } else if (restingHands(pose)) carryProfile(g, look, b, hand);
}

/* ── Things in hands ────────────────────────────────────────── */

function holdFacing(g: Grid, pose: Pose, b: Body, hand: Hand | null): void {
  const y = b.shoulder + 2;
  if (pose.hold === "paper" || pose.hold === "book") {
    for (let i = 0; i < 6; i++) g.row(y + i, b.cx - 6, b.cx + 5, S.paper, i === 0 ? 3 : 2);
    for (let i = 1; i < 5; i += 2) { g.row(y + i, b.cx - 5, b.cx - 2, S.paper, 1); g.row(y + i, b.cx + 1, b.cx + 4, S.paper, 1); }
    for (let i = 0; i < 6; i++) g.set(b.cx - 1, y + i, S.paper, 1);
    g.set(b.cx - 6, y + 4, S.skin, 2);
    g.set(b.cx + 5, y + 4, S.skin, 1);
    return;
  }
  if (!hand) return;
  if (pose.hold === "phone") {
    for (const dy of [2, 3]) { g.set(hand.x, hand.y - dy, S.metal, 1); g.set(hand.x + 1, hand.y - dy, S.metal, 3); }
  } else if (pose.hold === "ballot") {
    g.row(hand.y + 1, hand.x - 1, hand.x + 2, S.paper, 3);
    g.row(hand.y + 2, hand.x - 1, hand.x + 2, S.paper, 2);
  }
}

function carryFacing(g: Grid, look: Look, b: Body, l: Hand, r: Hand): void {
  if (HANDS_FREE.has(look.prop)) return;
  switch (look.prop) {
    case "cane":
      for (let y = r.y + 1; y < FEET_Y; y++) g.set(r.x + 2, y, S.wood, 2);
      g.set(r.x + 1, r.y, S.wood, 3);
      g.set(r.x + 2, r.y, S.wood, 3);
      break;
    case "tote":
      for (let y = b.shoulder + 1; y < l.y; y++) g.set(l.x + 1, y, S.accent, 1);
      for (let i = 0; i < 5; i++) g.lit(l.y - 1 + i, l.x - 1, l.x + 2, S.accent, i === 0);
      break;
    case "briefcase": case "toolbox": {
      const slot = look.prop === "toolbox" ? S.accent : S.wood;
      g.set(l.x, l.y + 1, S.metal, 1);
      for (let i = 0; i < 4; i++) g.lit(l.y + 2 + i, l.x - 1, l.x + 2, slot, i === 0);
      break;
    }
    case "clipboard": case "book": {
      const slot = look.prop === "book" ? S.accent : S.paper;
      for (let i = 0; i < 5; i++) g.lit(l.y - 3 + i, l.x + 1, l.x + 4, slot, i === 0);
      if (look.prop === "clipboard") g.row(l.y - 3, l.x + 2, l.x + 3, S.metal, 1);
      else for (let i = 0; i < 5; i++) g.set(l.x + 4, l.y - 3 + i, S.paper, 2);
      break;
    }
    case "coffee":
      g.row(r.y - 2, r.x, r.x + 1, S.wood, 1);
      g.row(r.y - 1, r.x, r.x + 1, S.white, 3);
      g.row(r.y, r.x, r.x + 1, S.white, 1);
      break;
    default: break;
  }
}

function carryProfile(g: Grid, look: Look, b: Body, h: Hand): void {
  switch (look.prop) {
    case "cane":
      for (let y = h.y; y < FEET_Y; y++) g.set(h.x + 3, y, S.wood, 2);
      g.row(h.y - 1, h.x + 1, h.x + 3, S.wood, 3);
      break;
    case "tote":
      for (let y = b.shoulder + 1; y < h.y - 1; y++) g.set(b.cx, y, S.accent, 1);
      for (let i = 0; i < 5; i++) g.lit(h.y - 1 + i, h.x - 2, h.x + 3, S.accent, i === 0);
      break;
    case "briefcase": case "toolbox": {
      const slot = look.prop === "toolbox" ? S.accent : S.wood;
      g.row(h.y + 1, h.x, h.x + 1, S.metal, 1);
      for (let i = 0; i < 4; i++) g.lit(h.y + 2 + i, h.x - 2, h.x + 4, slot, i === 0);
      break;
    }
    case "clipboard": case "book":
      for (let i = 0; i < 5; i++) g.lit(h.y - 3 + i, h.x, h.x + 3, look.prop === "book" ? S.accent : S.paper, i === 0);
      break;
    case "coffee":
      g.row(h.y - 2, h.x + 1, h.x + 2, S.wood, 1);
      g.row(h.y - 1, h.x + 1, h.x + 2, S.white, 3);
      g.row(h.y, h.x + 1, h.x + 2, S.white, 1);
      break;
    default: break;
  }
}

/* ── To pixels ──────────────────────────────────────────────── */

/** Write the grid as RGBA at (ox, oy) of a `stride`-wide buffer, outlining
 *  the silhouette in the ink of whatever it borders. */
export function writeFrame(
  g: Grid, palette: Uint8ClampedArray, out: Uint8ClampedArray, stride: number, ox: number, oy: number,
): void {
  for (let y = 0; y < FRAME_H; y++) {
    for (let x = 0; x < FRAME_W; x++) {
      let v = g.px[y * FRAME_W + x];
      if (!v) {
        const border = g.get(x, y + 1) || g.get(x - 1, y) || g.get(x + 1, y) || g.get(x, y - 1);
        if (!border) continue;
        v = border & ~3;
      }
      const k = ((oy + y) * stride + ox + x) * 4;
      const p = v * 4;
      out[k] = palette[p];
      out[k + 1] = palette[p + 1];
      out[k + 2] = palette[p + 2];
      out[k + 3] = palette[p + 3];
    }
  }
}
