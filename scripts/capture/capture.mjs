#!/usr/bin/env node
/**
 * Township's pictures of itself.
 *
 * Serves the built demo, plays the recordings and photographs them. Every
 * picture is a moment of a town's own story, reached the way a visitor would
 * reach it. Anything that goes wrong in the page fails the run.
 *
 *   node scripts/capture/capture.mjs               everything
 *   node scripts/capture/capture.mjs film towns    some of it: film, pages,
 *                                                  towns, phone, cover, faces
 *
 * Needs `make capture-setup` once and `make demo-build` first.
 *   TOWNSHIP_CAPTURE_PORT    preview port (4174)
 *   TOWNSHIP_CAPTURE_ORIGIN  photograph a server that is already running
 *   TOWNSHIP_CAPTURE_OUT     put the pictures somewhere other than docs/media
 *   PYTHON                   Python with Pillow, for the film (.venv, then python3)
 */
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { FPS, film } from "./film.mjs";
import { MEDIA, PYTHON, ROOT, browser, goTo, newPage, openPage, openTown, pause, serve, shoot } from "./stage.mjs";

const PARTS = ["film", "pages", "towns", "phone", "cover", "faces"];
const args = process.argv.slice(2);
if (args.some((a) => !PARTS.includes(a))) {
  console.log(`usage: node scripts/capture/capture.mjs [${PARTS.join("|")} ...]`);
  process.exit(args.includes("--help") || args.includes("-h") ? 0 : 2);
}
const wanted = new Set(args.length > 0 ? args : PARTS);

const TOWNS = {
  "nj11-2026": ["dover", "montclair", "parsippany", "randolph"],
  "millbrook-budget": ["millbrook-village", "harlow-crossing"],
};
const PAGES = join(MEDIA, "demo-player");
const SCENES = join(MEDIA, "scene");
const PHONE = join(MEDIA, "mobile");
for (const dir of [PAGES, SCENES, PHONE]) mkdirSync(dir, { recursive: true });

const run = (command, argv) => {
  const { status } = spawnSync(command, argv, { cwd: ROOT, stdio: "inherit" });
  if (status !== 0) throw new Error(`${command} ${argv[0]} failed`);
};

/* ── The pages, as the story goes through them ────────────── */

async function pages(b, origin, failures) {
  const page = await newPage(b, failures);
  // The title page turns by itself after a while: be there when it opens.
  await page.goto(`${origin}/?scenario=nj11-2026#/town/dover`);
  await page.getByRole("region", { name: "Dover: how this begins" }).waitFor({ timeout: 45_000 });
  await page.waitForFunction(() => window.__town);
  await page.waitForTimeout(1200);
  await shoot(page, join(PAGES, "01-title.png"));

  await openTown(page, origin, "dover");
  // The first words of a talk, the moment they have been said, by someone who
  // has walked over to say them.
  await goTo(page, { kind: "talk", title: "The number that kept Carlos awake" });
  await page.waitForFunction(() => {
    const said = document.querySelector(".say--line .say-text");
    return said?.textContent.startsWith("\u201c") && [...said.querySelectorAll("span")].every((word) => word.classList.contains("on"));
  }, null, { timeout: 40_000, polling: 50 });
  await shoot(page, join(PAGES, "02-talk.png"));

  const turn = await goTo(page, { kind: "turn", who: "carlos-restrepo" });
  // Until it has happened: the page does not give the end away.
  await page.waitForFunction((i) => { const { engine, story } = window.__demoPlayer; return engine.view.placed?.index === i && engine.view.position > story.steps[i].at; }, turn, { timeout: 30_000 });
  await page.waitForTimeout(1600);
  await shoot(page, join(PAGES, "03-turn.png"));

  // Everything one day's talk moved, across the town.
  await goTo(page, { kind: "turn", nth: 4 });
  await page.waitForTimeout(6500);
  await page.getByRole("tab", { name: "Today" }).click();
  await page.getByRole("button", { name: "See the threads across town" }).click();
  await page.waitForTimeout(3600);
  await shoot(page, join(PAGES, "04-threads.png"));
  await page.getByRole("button", { name: "Put the threads away" }).click();

  // His own page, while he is talking to somebody.
  await goTo(page, { kind: "talk", who: "carlos-restrepo", nth: 2 });
  await page.getByRole("tab", { name: "Residents" }).click();
  await page.getByRole("button", { name: /Carlos Restrepo/ }).first().click();
  await page.locator(".say--line").first().waitFor({ timeout: 40_000 });
  await page.waitForTimeout(2600);
  await shoot(page, join(PAGES, "05-person.png"));
  await page.keyboard.press("Escape");
  await page.getByRole("tab", { name: "Story" }).click();

  // Somebody at the ballot box, with the paper over the slot.
  await page.evaluate(() => {
    const { story, goToStep } = window.__demoPlayer;
    goToStep(story.steps.findIndex((s) => s.kind === "vote" && s.eligible));
  });
  await page.waitForFunction(() => [...window.__townshipScene.agentSprites.values()].some((a) => /:vote:/.test(a.bodySprite.frame.name)), null, { timeout: 30_000, polling: 30 });
  await shoot(page, join(PAGES, "06-vote.png"));

  await goTo(page, { kind: "count" });
  await page.waitForTimeout(3800);
  await shoot(page, join(PAGES, "07-count.png"));
  await page.locator(".results-overlay").waitFor({ timeout: 60_000 });
  await page.waitForTimeout(900);
  await shoot(page, join(PAGES, "08-results.png"));
  await page.keyboard.press("Escape");

  // The same document: the ledger as it stands when the count is in.
  await page.getByRole("slider", { name: "Place in the recording" }).press("End");
  await page.getByRole("link", { name: "Ledger" }).first().click();
  await page.locator(".lg-river").waitFor();
  await page.waitForTimeout(1800);
  await shoot(page, join(PAGES, "10-ledger.png"));

  await openPage(page, origin, "/map");
  await page.locator(".atlas-site").first().waitFor();
  await page.waitForTimeout(1600);
  await shoot(page, join(PAGES, "09-map.png"));
  await openPage(page, origin, "/gods-view");
  await page.locator(".wi-person").first().waitFor();
  await page.waitForTimeout(1600);
  await shoot(page, join(PAGES, "11-news.png"));
  for (const [scenario, file] of [["nj11-2026", "atlas-nj11.png"], ["millbrook-budget", "atlas-millbrook.png"]]) {
    await openPage(page, origin, "/map", scenario);
    await page.locator(".atlas-site").first().waitFor();
    await page.waitForTimeout(1600);
    await shoot(page.locator(".atlas-spread"), join(SCENES, file));
  }
  await page.context().close();
}

/* ── The towns, by day and by night ───────────────────────── */

/** A whole town, from edge to edge, one pixel to a pixel. */
async function townPicture(page, origin, scenario, town, { day, hour }) {
  // A fresh page each time: the last picture left the town frozen.
  await page.goto("about:blank");
  await page.goto(`${origin}/?scenario=${scenario}&capture=1#/town/${town}`);
  await page.waitForFunction(() => window.__town && window.__demoPlayer?.ready, null, { timeout: 60_000 });
  await page.addStyleTag({ content: ".stage { position: fixed !important; inset: 0 !important; z-index: 999; } .stage > :not(.stage-canvas) { display: none !important; }" });
  await page.evaluate(async ([d, h]) => {
    const { engine } = window.__demoPlayer;
    window.__demoPlayer.pause();
    // The beat of that day whose light this is.
    const at = () => engine.view.chapters.find((c) => (c.dayIndex ?? 1) === d)?.index ?? 0;
    for (let i = 0; i < 100 && !engine.eventAt(at() + 400); i++) await new Promise((r) => setTimeout(r, 200));
    let i = at();
    while (engine.eventAt(i + 1) && !(engine.eventAt(i).type === "world_clock_tick" && engine.eventAt(i).hour >= h)) i++;
    engine.seekTo(i + 60);
  }, [day, Math.min(hour, 18)]);
  await page.waitForTimeout(900);
  await page.evaluate((h) => { window.__town.setWeather("clear"); window.__town.setWorldTime(h, 0); window.__town.frame(600, 400, 1); }, hour);
  await page.waitForTimeout(900);
  await page.evaluate(() => window.__town.freeze());
  await page.waitForTimeout(250);
}

async function towns(b, origin, failures) {
  const page = await newPage(b, failures, { width: 1200, height: 800 });
  for (const [scenario, ids] of Object.entries(TOWNS)) {
    for (const town of ids) {
      for (const [name, hour] of [["day", 13], ["night", 21]]) {
        await townPicture(page, origin, scenario, town, { day: 4, hour });
        await shoot(page, join(SCENES, `${town}-${name}.png`));
      }
    }
  }
  await page.context().close();
}

/* ── On a phone ───────────────────────────────────────────── */

async function phone(b, origin, failures) {
  const page = await newPage(b, failures, { width: 390, height: 844, scale: 2, phone: true });
  await openPage(page, origin, "/map");
  await page.waitForTimeout(1600);
  await shoot(page, join(PHONE, "map.png"));
  await openTown(page, origin, "dover");
  await goTo(page, { kind: "talk", title: "The number that kept Carlos awake" });
  await page.locator(".say--line").first().waitFor({ timeout: 40_000 });
  await page.waitForTimeout(3600);
  await pause(page);
  await shoot(page, join(PHONE, "town.png"));
  await page.context().close();
}

/* ── Everything asked for ─────────────────────────────────── */

const failures = [];
const { origin, stop } = await serve();
const b = await browser();
try {
  if (wanted.has("film")) {
    const frames = mkdtempSync(join(tmpdir(), "township-film-"));
    const n = await film(b, origin, failures, frames);
    console.log(`film: ${n} frames`);
    run(PYTHON, [join("scripts", "capture", "make_film.py"), frames, join(MEDIA, "hero.webp"), String(FPS)]);
    if (process.env.TOWNSHIP_KEEP_FRAMES) console.log(`film: frames kept in ${frames}`);
    else rmSync(frames, { recursive: true, force: true });
  }
  if (wanted.has("pages")) await pages(b, origin, failures);
  if (wanted.has("towns")) await towns(b, origin, failures);
  if (wanted.has("phone")) await phone(b, origin, failures);
  if (failures.length > 0) throw new Error(`the page reported problems:\n${[...new Set(failures)].join("\n")}`);
} finally {
  await b.close();
  stop();
}
if (wanted.has("cover")) run(process.execPath, [join("scripts", "brand", "cover.mjs")]);
if (wanted.has("faces")) run(process.execPath, [join("scripts", "capture", "residents.mjs")]);
console.log(`capture: ${[...wanted].join(", ")} written to ${MEDIA}`);
