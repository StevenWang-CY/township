#!/usr/bin/env node
/**
 * Pictures of a town that is running for real.
 *
 * What a recording cannot show: arriving, walking up to somebody and talking,
 * a question put to everyone, and a campaign as it is lived. The residents are
 * played by the deterministic mock, so there is no key, no cost and the same
 * town every time.
 *
 *   node scripts/capture/live.mjs             everything
 *   node scripts/capture/live.mjs talk        some of it: arrive, talk, ask, run,
 *                                             details (the two the README shows)
 *
 * Start the zero-key stack first, on a scratch folder:
 *   LLM_PROVIDER=mock TOWNSHIP_RUNS_DIR=/tmp/township/runs \
 *     TOWNSHIP_STATE_DIR=/tmp/township/state TOWNSHIP_CACHE_PATH=/tmp/township/cache.json \
 *     uvicorn backend.main:app --port 8001
 *   cd frontend && npx vite
 *
 *   TOWNSHIP_LIVE_ORIGIN  where the app is (http://localhost:5173)
 *   TOWNSHIP_CAPTURE_OUT  put the pictures somewhere other than docs/media
 */
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { MEDIA, boxOf, browser, closeUp, newPage, shoot } from "./stage.mjs";

const PARTS = ["arrive", "talk", "ask", "run", "details"];
const args = process.argv.slice(2);
if (args.some((a) => !PARTS.includes(a))) {
  console.log(`usage: node scripts/capture/live.mjs [${PARTS.join("|")} ...]`);
  process.exit(args.includes("--help") || args.includes("-h") ? 0 : 2);
}
const wanted = new Set(args.length > 0 ? args : PARTS);
const ORIGIN = process.env.TOWNSHIP_LIVE_ORIGIN ?? "http://localhost:5173";
const OUT = join(MEDIA, "live");
const DETAILS = join(MEDIA, "details");
for (const dir of [OUT, DETAILS]) mkdirSync(dir, { recursive: true });

const answering = await fetch(`${ORIGIN}/api/scenario`).then((r) => r.ok, () => false);
if (!answering) {
  console.error(`live: nothing answers at ${ORIGIN}. Start the mock backend and Vite first (see the top of this file).`);
  process.exit(1);
}

const status = (page) => page.evaluate(() => fetch("/api/simulation/status").then((r) => r.json()));
const speed = (page, multiplier) => page.evaluate((m) => fetch("/api/simulation/speed", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ multiplier: m }) }), multiplier);

async function open(page, path) {
  await page.goto(`${ORIGIN}${path}`);
  await page.locator("h1").first().waitFor({ timeout: 45_000 });
  await page.evaluate(() => document.fonts.ready);
}

/** Move in: the page everybody meets first in a live town. */
async function arrive(page, taken = false) {
  await open(page, "/onboarding");
  await page.getByLabel("Your name").fill("Robin Ellis");
  await page.getByRole("radio", { name: /Dover/ }).check();
  await page.getByLabel("What do you care about?").fill("Rent, the train into the city");
  // Back to the top of the page, and nobody's cursor in it.
  await page.evaluate(() => { document.activeElement?.blur(); document.querySelector("main").scrollTo(0, 0); });
  await page.waitForTimeout(1200);
  if (taken) await shoot(page, join(OUT, "arriving.png"));
  await page.getByRole("button", { name: /^Move to / }).click();
  await page.waitForFunction(() => window.__townshipScene?.getPlayerSprite(), null, { timeout: 45_000 });
  await page.waitForTimeout(2600);
  if (taken) await shoot(page, join(OUT, "in-the-street.png"));
}

/** Ask somebody the first thing there is to ask them, and hear the answer. */
async function talk(page, picture) {
  await page.getByRole("tab", { name: "Residents" }).click();
  await page.getByRole("button", { name: /Maria Santos/ }).first().click();
  await page.getByRole("button", { name: /^Talk/ }).first().click();
  const panel = page.getByRole("dialog", { name: "Maria Santos" });
  await panel.waitFor({ timeout: 20_000 });
  await panel.locator(".chat-asks button").first().click();
  await panel.locator(".exchange-theirs").first().waitFor({ timeout: 30_000 });
  await page.waitForTimeout(1600);
  await picture();
  await panel.getByRole("button", { name: "Walk away" }).click();
}

/** Something that never happened, put to everybody at once. */
async function ask(page) {
  await open(page, "/gods-view");
  const imagined = page.locator(".wi-imagined li", { hasText: "Healthcare Premiums" });
  await imagined.locator("summary").click();
  await imagined.getByRole("button", { name: "Use this one" }).click();
  await page.getByRole("button", { name: "Ask the residents" }).click();
  await page.locator(".wi-person").first().waitFor({ timeout: 120_000 });
  await page.waitForTimeout(2600);
}

const scrollTo = async (page, selector, above) => {
  await page.locator(selector).evaluate((el, px) => { const main = el.closest("main"); main.scrollTo({ top: main.scrollTop + el.getBoundingClientRect().top - main.getBoundingClientRect().top - px, behavior: "instant" }); }, above);
  await page.waitForTimeout(500);
};

/** Two things near enough to read: what somebody answers, and what everybody makes of the news. */
async function details(b) {
  const page = await newPage(b, failures, { scale: 2 });
  await arrive(page);
  await talk(page, async () => {
    const said = await boxOf(page, ".chat-who");
    await closeUp(page, join(DETAILS, "talking.png"), said.x, said.y, said.width);
  });
  await page.context().close();
  // Narrow, so that the whole crowd and what the rings mean fit in one look.
  const narrow = await newPage(b, failures, { width: 700, height: 900, scale: 2 });
  await ask(narrow);
  await scrollTo(narrow, ".wi-took", 24);
  const crowd = await boxOf(narrow, ".wi-took");
  await closeUp(narrow, join(DETAILS, "what-if.png"), 10, crowd.y - 10, 680);
  await narrow.context().close();
}

/** A campaign half lived, and its own account of itself once it is over. */
async function run(page) {
  await open(page, "/dashboard");
  await page.getByRole("button", { name: "Plan a campaign" }).click();
  await page.getByLabel("Days").fill("6");
  await page.getByRole("button", { name: "Start the campaign" }).click();
  while (!(await status(page)).is_running) await page.waitForTimeout(300);
  // The first days go by quickly, and then at the pace people live them.
  await speed(page, 16);
  while ((await status(page)).progress < 0.5) await page.waitForTimeout(300);
  await speed(page, 1);
  await page.waitForTimeout(2600);
  await shoot(page, join(OUT, "ledger-midway.png"));
  await speed(page, 16);
  const recap = page.locator(".ledger-section:has(.lg-recap)");
  await recap.waitFor({ timeout: 180_000 });
  await recap.evaluate((el) => el.closest("main").scrollTo({ top: el.offsetTop + 40, behavior: "instant" }));
  await page.waitForTimeout(900);
  await shoot(page, join(OUT, "recap.png"));
}

const b = await browser();
const failures = [];
const page = await newPage(b, failures);
try {
  if ((await fetch(`${ORIGIN}/api/simulation/status`).then((r) => r.json())).is_running) throw new Error("a run is under way; wait for it to finish");
  if (wanted.has("details")) await details(b);
  if (wanted.has("arrive") || wanted.has("talk")) await arrive(page, wanted.has("arrive"));
  if (wanted.has("talk")) await talk(page, () => shoot(page, join(OUT, "talking.png")));
  if (wanted.has("ask")) {
    await ask(page);
    await scrollTo(page, ".wi-scene", 24);
    await shoot(page, join(OUT, "asked.png"));
  }
  if (wanted.has("run")) await run(page);
} finally {
  await b.close();
}
if (failures.length > 0) {
  console.error(`live: something went wrong in the page:\n${[...new Set(failures)].join("\n")}`);
  process.exit(1);
}
console.log(`live: pictures are in ${OUT}`);
