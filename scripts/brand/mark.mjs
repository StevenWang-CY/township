#!/usr/bin/env node
/**
 * Township's mark in every version there is: the two houses that are a closing
 * quotation mark, the name, the name closed by the houses, and the icon.
 *
 * The drawing itself is in `frontend/src/lib/mark.ts`, where the app reads it
 * too, and the name is in `wordmark.txt`. Everything else is written from
 * those two.
 *
 *   node scripts/brand/mark.mjs        needs `make capture-setup`, for the PNGs
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { MARK, MARK_SMALL } from "../../frontend/src/lib/mark.ts";
import { ROOT, browser } from "../capture/stage.mjs";

const BRAND = join(ROOT, "docs", "media", "brand");
const PUBLIC = join(ROOT, "frontend", "public");

const INK = "#2B2230";
const PAPER = "#FBF7EE";
/** Lamplight in a dark house, in a pale one, and against an evening sky. */
const LAMP = { onInk: "#EFA42B", onPaper: "#E8962A", atDusk: "#FFE6A8" };
/** The sky behind the icon: the cover's, a little earlier in the evening. */
const DUSK = [[0, "#B4727A"], [0.5, "#E09A74"], [1, "#F6D093"]];

const svg = (w, h, body) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="Township">\n  ${body}\n</svg>\n`;

/** Pale walls are cut away round their lights, so that amber never has to
 *  shine against cream. */
export const houses = (m, wall, light, at, pale = false) =>
  `<g transform="${at}"><path fill="${wall}" fill-rule="evenodd" d="${m.house}${pale ? m.windowFrame : ""}"/><path fill="${light}" d="${m.window}"/>`
  + `<g transform="translate(${m.next})"><path fill="${wall}" fill-rule="evenodd" d="${m.house}${pale ? m.doorFrame : ""}"/><path fill="${light}" d="${m.door}"/></g></g>`;

/* ── The name ─────────────────────────────────────────────── */

/** "Township" in Newsreader Medium at its display size, as outlines: 100 units
 *  to the em, standing on y = 0. Its tall letters reach 74.3. */
const WORD = readFileSync(new URL("./wordmark.txt", import.meta.url), "utf8").trim();
const WORD_WIDE = 453.2;
const BASE = 77;
/** The houses after the name: half an em high, their peaks level with the h. */
const CLOSE = { high: 50, gap: 5, top: BASE - 74.6 };

const name = (ink, x = 0) => `<path fill="${ink}" transform="translate(${x} ${BASE})" d="${WORD}"/>`;

const lockup = (ink, light, pale) => {
  const k = CLOSE.high / MARK.h;
  return svg(Math.ceil(WORD_WIDE + CLOSE.gap + MARK.w * k + 1), 100,
    `${name(ink)}\n  ${houses(MARK, ink, light, `translate(${WORD_WIDE + CLOSE.gap} ${CLOSE.top}) scale(${k.toFixed(5)})`, pale)}`);
};

/* ── The icon ─────────────────────────────────────────────── */

/** The houses against the evening. `fill` is how much of the width they take. */
const icon = (m, side, fill, radius) => {
  const k = (side * fill) / m.w;
  const x = (side - m.w * k) / 2;
  const y = (side - m.h * k) / 2 + side * 0.015; // their weight is in the roofs
  const sky = DUSK.map(([o, c]) => `<stop offset="${o}" stop-color="${c}"/>`).join("");
  return svg(side, side,
    `<defs><linearGradient id="dusk" x1="0" y1="0" x2="0" y2="1">${sky}</linearGradient></defs>\n  <rect width="${side}" height="${side}" rx="${side * radius}" fill="url(#dusk)"/>\n  ${houses(m, INK, LAMP.atDusk, `translate(${+x.toFixed(3)} ${+y.toFixed(3)}) scale(${+k.toFixed(5)})`)}`);
};
const large = icon(MARK, 64, 0.7, 0.22);
const small = icon(MARK_SMALL, 16, 14 / 16, 0.22);

/* ── Every version of it ──────────────────────────────────── */

const drawings = {
  [join(BRAND, "mark.svg")]: svg(MARK.w, MARK.h, houses(MARK, INK, LAMP.onInk, "translate(0)")),
  [join(BRAND, "mark-dark.svg")]: svg(MARK.w, MARK.h, houses(MARK, PAPER, LAMP.onPaper, "translate(0)", true)),
  [join(BRAND, "wordmark.svg")]: svg(455, 100, name(INK, 1)),
  [join(BRAND, "wordmark-dark.svg")]: svg(455, 100, name(PAPER, 1)),
  [join(BRAND, "lockup.svg")]: lockup(INK, LAMP.onInk, false),
  [join(BRAND, "lockup-dark.svg")]: lockup(PAPER, LAMP.onPaper, true),
  [join(BRAND, "icon.svg")]: large,
  [join(PUBLIC, "favicon.svg")]: small,
};

/** Pictures of the drawings: where, how large, of what. The last two fill
 *  their squares, because a phone cuts its own corners. */
const pictures = [
  [join(BRAND, "icon-512.png"), 512, large],
  [join(BRAND, "icon-128.png"), 128, large],
  [join(BRAND, "icon-32.png"), 32, small],
  [join(PUBLIC, "favicon.png"), 32, small],
  [join(PUBLIC, "apple-touch-icon.png"), 180, icon(MARK, 64, 0.64, 0)],
  [join(PUBLIC, "icon-512.png"), 512, icon(MARK, 64, 0.56, 0)],
];

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  for (const [path, text] of Object.entries(drawings)) writeFileSync(path, text);
  const b = await browser();
  try {
    const page = await b.newPage();
    for (const [path, side, picture] of pictures) {
      await page.setViewportSize({ width: side, height: side });
      await page.setContent(`<style>body{margin:0}svg{display:block;width:${side}px;height:${side}px}</style>${picture}`);
      await page.screenshot({ path, omitBackground: true });
    }
  } finally {
    await b.close();
  }
  console.log(`brand: ${Object.keys(drawings).length} drawings and ${pictures.length} pictures written`);
}
