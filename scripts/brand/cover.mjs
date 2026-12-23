#!/usr/bin/env node
/**
 * Township's cover: the picture a link unfolds into, and the top of the README.
 *
 * Two chimneys open a quotation in the evening sky, the name follows, and the
 * two houses of the mark close it. The town is painted by its own art kit
 * (`cover.py`) and the residents by the game's own painter; this lays the soft
 * light and the lettering over them.
 *
 *   node scripts/brand/cover.mjs       needs `make capture-setup` once
 *   PYTHON                             Python with Pillow (.venv, then python3)
 */
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { MARK } from "../../frontend/src/lib/mark.ts";
import { figure } from "../capture/residents.mjs";
import { FRONTEND, MEDIA, PYTHON, ROOT, browser } from "../capture/stage.mjs";
import { houses } from "./mark.mjs";

const PAPER = "#FBF7EE";

/** Who is out this evening: a resident, a pose, and which way they face. */
const OUT_TONIGHT = {
  speaker: ["esperanza-guzman", "talk", 2, "side"],
  listener: ["carlos-restrepo", "listen", 0, "side", true],
  three_a: ['michael-"mike"-brennan', "talk", 4, "side"],
  three_b: ["maria-santos", "listen", 0, "down"],
  three_c: ["jordan-williams", "think", 0, "side", true],
  reader: ["tom-kowalski", "read", 0, "down"],
  friend: ["vikram-iyer", "walk", 6, "side", true],
  walker: ["rosa-chen", "walk", 2, "side", true],
};

const folder = mkdtempSync(join(tmpdir(), "township-cover-"));
for (const [name, who] of Object.entries(OUT_TONIGHT)) writeFileSync(join(folder, `${name}.png`), figure(...who));
if (spawnSync(PYTHON, [join(ROOT, "scripts", "brand", "cover.py"), folder], { stdio: "inherit" }).status !== 0) throw new Error("cover: the painting failed");

const lights = JSON.parse(readFileSync(join(folder, "light.json"), "utf8"));
const painting = readFileSync(join(folder, "texels.png")).toString("base64");
const word = readFileSync(new URL("./wordmark.txt", import.meta.url), "utf8").trim();
const font = (file) => readFileSync(join(FRONTEND, "src", "assets", "fonts", file)).toString("base64");

/** Light round a point of the painting, whose texels are two pixels here. */
const glow = (x, y, rx, ry, strength, of) => `<ellipse cx="${x * 2}" cy="${y * 2}" rx="${rx * 2}" ry="${ry * 2}" fill="url(#${of})" opacity="${strength}"/>`;
const falloff = (id, ...stops) => `<radialGradient id="${id}">${stops.map(([o, c, a]) => `<stop offset="${o}" stop-color="${c}" stop-opacity="${a}"/>`).join("")}</radialGradient>`;

const TITLE = { x: 582, y: 176, em: 125 };
const page = `<!doctype html><style>
  @font-face { font-family: Newsreader; src: url(data:font/woff2;base64,${font("newsreader-latin.woff2")}); font-weight: 400 700; }
  @font-face { font-family: Inter; src: url(data:font/woff2;base64,${font("inter-latin.woff2")}); font-weight: 400 700; }
  body { position: relative; width: 1280px; height: 640px; margin: 0; overflow: hidden; }
  img, svg { position: absolute; inset: 0; display: block; width: 1280px; height: 640px; }
  img { image-rendering: pixelated; }
</style>
<img src="data:image/png;base64,${painting}" alt="">
<svg viewBox="0 0 1280 640" style="mix-blend-mode: screen">
  <defs>
    ${falloff("warm", [0, "#ffc473", 0.85], [0.35, "#f59b4a", 0.34], [1, "#d9743a", 0])}
    ${falloff("flame", [0, "#fff3cf", 1], [0.5, "#ffd98f", 0.6], [1, "#ffd98f", 0])}
    ${falloff("point", [0, "#d9f1ff", 1], [0.4, "#5aa9e0", 0.6], [1, "#4a8fc4", 0])}
  </defs>
  ${lights.lamps.map(([x, y]) => glow(x, y, 62, 58, 0.62, "warm") + glow(x, y, 9, 9, 1, "flame")).join("")}
  ${lights.windows.map(([x, y, w, h]) => glow(x, y, w * 0.95 + 9, h * 0.9 + 10, 0.36, "warm")).join("")}
  ${glow(...lights.point, 6, 6, 0.75, "point")}
</svg>
<svg viewBox="0 0 1280 640">
  <g transform="translate(${TITLE.x} ${TITLE.y}) scale(${TITLE.em / 100})">
    <path fill="${PAPER}" d="${word}"/>
    ${houses(MARK, PAPER, "#F3A93A", `translate(458.2 -74.6) scale(${50 / MARK.h})`, true)}
  </g>
  <text x="${TITLE.x + 4}" y="${TITLE.y + 55}" fill="#EEDCCB" font-family="Newsreader" font-size="31" letter-spacing="-.2">Put a question to a small town.</text>
  <text x="1240" y="618" text-anchor="end" fill="#C9B8C2" font-family="Inter" font-weight="500" font-size="15.5">A simulation, not a poll.</text>
</svg>`;

const b = await browser();
try {
  for (const [file, scale] of [["social-preview.png", 1], ["cover.png", 2]]) {
    const tab = await b.newPage({ viewport: { width: 1280, height: 640 }, deviceScaleFactor: scale });
    await tab.setContent(page);
    await tab.evaluate(() => document.fonts.ready);
    await tab.screenshot({ path: join(MEDIA, file) });
    await tab.close();
  }
} finally {
  await b.close();
}
rmSync(folder, { recursive: true, force: true });
console.log(`cover: cover.png and social-preview.png written to ${MEDIA}`);
