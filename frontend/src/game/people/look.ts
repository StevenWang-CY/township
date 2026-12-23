/**
 * look — how a resident is described to the painter.
 *
 * A look is plain data. Shipped scenarios author one per resident in
 * `scenarios/<id>/cast.json`; a package that ships none still gets a
 * plausible, stable person derived from the persona's own age and work.
 * Nothing here is inferred from a name: a derived look never guesses at
 * gender, faith or ethnicity.
 *
 * Pure module: no Phaser, no DOM.
 */
import { fnv1a, mulberry32 } from "../../lib/hash.ts";

export const HAIR_STYLES = [
  "short", "crop", "buzz", "curly", "afro", "wavy", "bob", "long", "ponytail",
  "bun", "updo", "braids", "locs", "balding", "bald",
] as const;
export const HAIR_COLORS = [
  "black", "darkbrown", "brown", "auburn", "red", "blond", "grey", "white",
] as const;
export const FACIAL_HAIR = ["none", "stubble", "mustache", "beard", "whitebeard"] as const;
export const HEADWEAR = [
  "none", "cap", "flatcap", "beanie", "visor", "sunhat", "hardhat", "chefhat",
  "kippah", "headscarf", "turban",
] as const;
export const TOPS = [
  "tee", "shirt", "buttoned", "polo", "blouse", "sweater", "cardigan", "hoodie",
  "vest", "blazer", "suit", "jacket", "coat", "scrubs", "apron", "overalls",
  "hivis", "uniform", "clerical", "kurta", "dress",
] as const;
export const BOTTOMS = ["trousers", "slacks", "jeans", "shorts", "skirt", "longskirt"] as const;
export const PROPS = [
  "none", "cane", "tote", "briefcase", "clipboard", "book", "phone", "coffee",
  "toolbox", "stethoscope", "camera", "backpack",
] as const;
export const CLOTH_COLORS = [
  "cream", "white", "oat", "sand", "khaki", "mustard", "ochre", "rust", "brick",
  "maroon", "berry", "rose", "blush", "coral", "plum", "lavender", "slate", "navy", "denim", "teal",
  "mint", "sage", "moss", "forest", "charcoal", "stone", "brown", "black", "hivis",
] as const;

export type HairStyle = (typeof HAIR_STYLES)[number];
export type HairColor = (typeof HAIR_COLORS)[number];
export type FacialHair = (typeof FACIAL_HAIR)[number];
export type Headwear = (typeof HEADWEAR)[number];
export type Top = (typeof TOPS)[number];
export type Bottom = (typeof BOTTOMS)[number];
export type Prop = (typeof PROPS)[number];
export type ClothColor = (typeof CLOTH_COLORS)[number];

export interface Look {
  /** Skin tone, 1 (lightest) to 8 (deepest). */
  skin: number;
  hair: HairStyle;
  hairColor: HairColor;
  facialHair: FacialHair;
  eyewear: boolean;
  headwear: Headwear;
  top: Top;
  topColor: ClothColor;
  bottom: Bottom;
  bottomColor: ClothColor;
  /** Hats, aprons, ties, sashes, straps. */
  accent: ClothColor;
  prop: Prop;
  build: "slim" | "average" | "broad";
  height: "short" | "average" | "tall";
  /** Walks with a slight stoop and an unhurried step. */
  elder: boolean;
}

export const DEFAULT_LOOK: Look = {
  skin: 4, hair: "short", hairColor: "darkbrown", facialHair: "none", eyewear: false,
  headwear: "none", top: "shirt", topColor: "sage", bottom: "trousers", bottomColor: "charcoal",
  accent: "slate", prop: "none", build: "average", height: "average", elder: false,
};

function pick<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return typeof value === "string" && (allowed as readonly string[]).includes(value) ? (value as T) : fallback;
}

/** Read an authored look. Unknown values fall back field by field, so one
 *  typo costs a resident their hat, never their presence. */
export function parseLook(raw: unknown): Look | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const D = DEFAULT_LOOK;
  const skin = Number(r.skin);
  return {
    skin: Number.isFinite(skin) ? Math.max(1, Math.min(8, Math.round(skin))) : D.skin,
    hair: pick(r.hair, HAIR_STYLES, D.hair),
    hairColor: pick(r.hairColor, HAIR_COLORS, D.hairColor),
    facialHair: pick(r.facialHair, FACIAL_HAIR, D.facialHair),
    eyewear: r.eyewear === true,
    headwear: pick(r.headwear, HEADWEAR, D.headwear),
    top: pick(r.top, TOPS, D.top),
    topColor: pick(r.topColor, CLOTH_COLORS, D.topColor),
    bottom: pick(r.bottom, BOTTOMS, D.bottom),
    bottomColor: pick(r.bottomColor, CLOTH_COLORS, D.bottomColor),
    accent: pick(r.accent, CLOTH_COLORS, D.accent),
    prop: pick(r.prop, PROPS, D.prop),
    build: pick(r.build, ["slim", "average", "broad"] as const, D.build),
    height: pick(r.height, ["short", "average", "tall"] as const, D.height),
    elder: r.elder === true,
  };
}

/** Stable identity of a look: equal looks share one painted texture. */
export function lookKey(l: Look): string {
  return [l.skin, l.hair, l.hairColor, l.facialHair, l.eyewear ? 1 : 0, l.headwear, l.top, l.topColor,
    l.bottom, l.bottomColor, l.accent, l.prop, l.build, l.height, l.elder ? 1 : 0].join("|");
}

/* ── Derived looks (packages without a cast.json) ───────────── */

export interface LookHints {
  age?: number | null;
  occupation?: string | null;
}

/** Work clothes a persona's own occupation names outright. */
const WORKWEAR: Array<{ test: RegExp; wear: Partial<Look> }> = [
  { test: /\b(nurse|nursing|medical|clinic|hospital|dental|physician|doctor|paramedic|aide)\b/i, wear: { top: "scrubs", topColor: "teal", bottomColor: "teal", prop: "stethoscope" } },
  { test: /\b(chef|cook|baker|restaurant|cafe|diner|deli|bodega|barista|grocer|butcher)\b/i, wear: { top: "apron", topColor: "white", accent: "brick" } },
  { test: /\b(construction|contractor|roofer|mason|laborer|road crew|foreman)\b/i, wear: { top: "hivis", topColor: "hivis", headwear: "hardhat", bottom: "jeans", bottomColor: "denim", prop: "toolbox" } },
  { test: /\b(mechanic|plumber|electrician|machinist|warehouse|janitor|custodian|maintenance)\b/i, wear: { top: "overalls", topColor: "stone", bottomColor: "denim" } },
  { test: /\b(farmer|farm|orchard|grower|gardener|landscap)/i, wear: { top: "overalls", topColor: "oat", bottomColor: "denim", headwear: "sunhat", accent: "sand" } },
  { test: /\b(driver|courier|postal|mail carrier|transit|conductor|officer|firefighter|guard)\b/i, wear: { top: "uniform", topColor: "slate", bottomColor: "charcoal" } },
  { test: /\b(lawyer|attorney|banker|finance|executive|broker|realtor|council)\b/i, wear: { top: "suit", topColor: "charcoal", bottomColor: "charcoal", accent: "maroon", prop: "briefcase" } },
  { test: /\b(teacher|professor|librarian|principal|tutor)\b/i, wear: { top: "cardigan", prop: "book" } },
  { test: /\b(student)\b/i, wear: { top: "hoodie", bottom: "jeans", bottomColor: "denim", prop: "backpack" } },
  { test: /\b(engineer|developer|analyst|designer|consultant|manager|tech)\b/i, wear: { top: "buttoned" } },
];

const EVERYDAY_TOPS: readonly Top[] = ["shirt", "sweater", "buttoned", "polo", "tee", "cardigan", "jacket", "hoodie"];
const EVERYDAY_COLORS: readonly ClothColor[] = [
  "cream", "oat", "mustard", "rust", "brick", "rose", "plum", "lavender", "teal", "sage", "moss", "forest", "maroon", "stone", "coral",
];
const EVERYDAY_HAIR: readonly HairStyle[] = ["short", "crop", "curly", "wavy", "bob", "ponytail", "bun", "locs", "afro", "long"];

/** A stable, ordinary person for anyone the package gives no look for. */
export function deriveLook(id: string, hints: LookHints = {}): Look {
  const rng = mulberry32(fnv1a(`look|${id}`));
  const one = <T,>(xs: readonly T[]): T => xs[Math.floor(rng() * xs.length)];
  // Always drawn, so knowing someone's age never changes their face.
  const guess = 24 + Math.floor(rng() * 45);
  const age = typeof hints.age === "number" && Number.isFinite(hints.age) ? hints.age : guess;
  const silver = age >= 68 ? 0.95 : age >= 58 ? 0.6 : age >= 50 ? 0.25 : 0;
  const hairColor: HairColor = rng() < silver
    ? (age >= 72 ? "white" : "grey")
    : one(["black", "black", "darkbrown", "darkbrown", "brown", "brown", "auburn", "blond"] as const);
  const look: Look = {
    ...DEFAULT_LOOK,
    skin: 1 + Math.floor(rng() * 8),
    hair: one(EVERYDAY_HAIR),
    hairColor,
    eyewear: rng() < (age >= 45 ? 0.4 : 0.2),
    top: one(EVERYDAY_TOPS),
    topColor: one(EVERYDAY_COLORS),
    bottom: one(["trousers", "jeans", "slacks"] as const),
    bottomColor: one(["charcoal", "denim", "khaki", "slate", "brown", "stone"] as const),
    accent: one(["slate", "maroon", "forest", "ochre", "cream"] as const),
    build: one(["slim", "average", "average", "broad"] as const),
    height: one(["short", "average", "average", "tall"] as const),
    elder: age >= 70,
  };
  const work = hints.occupation && !/\b(retired|former)/i.test(hints.occupation)
    ? WORKWEAR.find((w) => w.test.test(hints.occupation as string))
    : undefined;
  return work ? { ...look, ...work.wear } : look;
}

/* ── Fixed looks: passers-by and the player's wardrobe ──────── */

const of = (l: Partial<Look>): Look => ({ ...DEFAULT_LOOK, ...l });

/** Strangers on their way through town: plain clothes, muted colours. */
export const PASSERBY_LOOKS: readonly Look[] = [
  of({ skin: 3, hair: "short", hairColor: "brown", top: "jacket", topColor: "stone", bottomColor: "charcoal", prop: "briefcase" }),
  of({ skin: 6, hair: "crop", hairColor: "black", top: "hoodie", topColor: "charcoal", bottom: "jeans", bottomColor: "denim", prop: "backpack" }),
  of({ skin: 2, hair: "bob", hairColor: "blond", top: "coat", topColor: "oat", bottomColor: "slate", prop: "tote", accent: "brown" }),
  of({ skin: 5, hair: "long", hairColor: "darkbrown", top: "sweater", topColor: "stone", bottomColor: "charcoal", prop: "coffee" }),
  of({ skin: 4, hair: "balding", hairColor: "grey", top: "coat", topColor: "charcoal", bottomColor: "slate", eyewear: true }),
  of({ skin: 7, hair: "bun", hairColor: "black", top: "blazer", topColor: "slate", bottom: "skirt", bottomColor: "charcoal", prop: "tote", accent: "stone" }),
  of({ skin: 1, hair: "wavy", hairColor: "auburn", top: "jacket", topColor: "khaki", bottom: "jeans", bottomColor: "denim" }),
  of({ skin: 3, hair: "curly", hairColor: "black", top: "polo", topColor: "stone", bottomColor: "khaki", headwear: "cap", accent: "charcoal" }),
];

/** The six starting looks a visitor chooses from in onboarding. The keys are
 *  the sprite keys profiles have always stored. */
export const PLAYER_LOOKS: Readonly<Record<string, Look>> = {
  "char-player-1": of({ skin: 3, hair: "short", hairColor: "brown", top: "jacket", topColor: "moss", bottom: "jeans", bottomColor: "denim", prop: "backpack" }),
  "char-player-2": of({ skin: 7, hair: "locs", hairColor: "black", top: "sweater", topColor: "mustard", bottomColor: "charcoal" }),
  "char-player-3": of({ skin: 2, hair: "ponytail", hairColor: "auburn", top: "hoodie", topColor: "teal", bottom: "jeans", bottomColor: "denim", accent: "cream" }),
  "char-player-4": of({ skin: 5, hair: "wavy", hairColor: "black", top: "blouse", topColor: "rose", bottomColor: "slate" }),
  "char-player-5": of({ skin: 4, hair: "crop", hairColor: "black", top: "buttoned", topColor: "cream", bottomColor: "brown", facialHair: "stubble", eyewear: true }),
  "char-player-6": of({ skin: 1, hair: "bun", hairColor: "grey", top: "cardigan", topColor: "plum", bottomColor: "khaki", eyewear: true }),
};

/** What a visitor wears over their portrait, by the outfit they picked. */
export const PLAYER_OUTFITS: Readonly<Record<string, Partial<Look>>> = {
  casual: {},
  business: { top: "blazer", topColor: "navy", bottom: "slacks", bottomColor: "charcoal", prop: "briefcase" },
  labor: { top: "vest", topColor: "ochre", bottom: "jeans", bottomColor: "denim", headwear: "hardhat", prop: "none" },
  parent: { top: "sweater", topColor: "oat", bottom: "jeans", bottomColor: "slate", prop: "tote" },
};

export function playerLook(spriteKey: string | null | undefined, seed: string, outfit?: string | null): Look {
  const all = Object.values(PLAYER_LOOKS);
  const base = (spriteKey ? PLAYER_LOOKS[spriteKey] : undefined) ?? all[fnv1a(seed || "you") % all.length];
  return outfit && PLAYER_OUTFITS[outfit] ? { ...base, ...PLAYER_OUTFITS[outfit] } : base;
}
