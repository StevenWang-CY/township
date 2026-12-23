/**
 * What every capture needs: the built demo on a port, a browser, and ways to
 * get to a moment of a town's story.
 *
 * Moments are found, never staged: a step of the story, a tab, a click. No
 * model is called and no credential is read.
 */
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
export const FRONTEND = join(ROOT, "frontend");
/** Where the pictures go. */
export const MEDIA = process.env.TOWNSHIP_CAPTURE_OUT ? resolve(process.env.TOWNSHIP_CAPTURE_OUT) : join(ROOT, "docs", "media");
const { chromium } = createRequire(join(FRONTEND, "package.json"))("playwright");

const venv = join(ROOT, ".venv", "bin", "python");
/** Python with Pillow: the one named, the project's own, or whatever there is. */
export const PYTHON = process.env.PYTHON ?? (existsSync(venv) ? venv : "python3");

/** Serve `dist-demo`, or use the origin given in TOWNSHIP_CAPTURE_ORIGIN. */
export async function serve() {
  const given = process.env.TOWNSHIP_CAPTURE_ORIGIN;
  if (given) return { origin: given, stop: () => {} };
  if (!existsSync(join(FRONTEND, "dist-demo", "index.html"))) throw new Error("frontend/dist-demo is missing: run `make demo-build` first");
  const port = process.env.TOWNSHIP_CAPTURE_PORT ?? "4174";
  const child = spawn("npx", ["vite", "preview", "--outDir", "dist-demo", "--host", "127.0.0.1", "--port", port, "--strictPort"], { cwd: FRONTEND, stdio: "ignore" });
  const origin = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 80; i++) {
    if (await fetch(origin).then((r) => r.ok, () => false)) return { origin, stop: () => child.kill("SIGTERM") };
    await new Promise((r) => setTimeout(r, 250));
  }
  child.kill("SIGTERM");
  throw new Error(`the preview server did not start on ${origin}`);
}

/** A browser with a graphics card where there is one. */
export const browser = () => chromium.launch({ args: process.platform === "darwin" ? ["--use-gl=angle", "--use-angle=metal"] : [] });

/** A page that fails the capture on anything that goes wrong in it. */
export async function newPage(b, failures, { width = 1440, height = 900, scale = 1, still = false, phone = false } = {}) {
  const context = await b.newContext({
    viewport: { width, height }, deviceScaleFactor: scale, colorScheme: "light", isMobile: phone, hasTouch: phone,
    reducedMotion: still ? "reduce" : "no-preference",
  });
  const page = await context.newPage();
  page.on("pageerror", (e) => failures.push(`pageerror: ${e.message}`));
  page.on("console", (m) => { if (m.type() === "error") failures.push(`console.error: ${m.text()}`); });
  page.on("response", (r) => { if (r.status() >= 400) failures.push(`HTTP ${r.status()}: ${r.url()}`); });
  return page;
}

export async function openPage(page, origin, path, scenario = "nj11-2026") {
  // Nobody's pointer resting on a link of the page before.
  await page.mouse.move(1, 1);
  await page.goto(`${origin}/?scenario=${scenario}#${path}`);
  await page.locator("h1").first().waitFor({ timeout: 45_000 });
  await page.evaluate(() => document.fonts.ready);
}

/** Into a town, past its title page, with the whole recording at hand. */
export async function openTown(page, origin, town, scenario = "nj11-2026") {
  await page.addInitScript((id) => sessionStorage.setItem("township-opened", id), scenario);
  await openPage(page, origin, `/town/${town}`, scenario);
  await page.waitForFunction(() => window.__town && window.__demoPlayer?.ready && window.__demoPlayer.engine.eventAt(window.__demoPlayer.duration - 1), null, { timeout: 60_000 });
}

/** The index of a step: `{ kind, nth, who, title }`, title as a piece of it. */
export const findStep = (page, want) => page.evaluate(({ kind, nth = 0, who, title }) => {
  const all = window.__demoPlayer.story.steps.map((s, i) => ({ s, i }))
    .filter(({ s }) => s.kind === kind && (!title || s.title?.includes(title)) && (!who || s.agentId === who || s.people?.includes(who)));
  const found = all.at(nth);
  if (!found) throw new Error(`this story has no ${kind} ${title ?? who ?? nth}`);
  return found.i;
}, want);

/** Stand at the start of a step, and play from there. */
export async function goTo(page, want) {
  const index = await findStep(page, want);
  await page.evaluate((i) => window.__demoPlayer.goToStep(i), index);
  return index;
}

export const pause = (page) => page.evaluate(() => window.__demoPlayer.pause());
export const shoot = (target, path, more = {}) => target.screenshot({ path, animations: "allow", ...more });
export const boxOf = (page, selector) => page.locator(selector).first().boundingBox();
/** One thing, near enough to read in the README's column: 5 by 4, from this corner. */
export const closeUp = (page, path, x, y, width) => shoot(page, path, { clip: { x, y, width, height: width * 0.8 } });
