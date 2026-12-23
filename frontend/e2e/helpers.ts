import AxeBuilder from "@axe-core/playwright";
import { expect, type Page } from "@playwright/test";
import type { DemoPlayer } from "../src/hooks/useDemoFeed";
import type { TownScene } from "../src/game/TownScene";
import type { TownApi } from "../src/game/town/captureApi";

/** What the app leaves on `window` for tests and captures. */
export type Hooks = Window & { __townshipScene: TownScene; __town: TownApi; __demoPlayer: DemoPlayer };

/** A cold start draws the whole town once; without a graphics card, slowly. */
export const BOOT_MS = 30_000;

/** Page errors and console errors, for a test that expects none. */
export function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(`pageerror: ${error.message}`));
  page.on("console", (message) => { if (message.type() === "error") errors.push(`console.error: ${message.text()}`); });
  return errors;
}

/** Keep a file back, as a slow line would, until the test lets it go. */
export async function keepBack(page: Page, file: RegExp): Promise<() => void> {
  let letGo = () => {};
  const gone = new Promise<void>((resolve) => { letGo = resolve; });
  await page.route(file, async (route) => { await gone; await route.continue(); });
  return letGo;
}

/** Walk straight into a town, past its title page. */
export async function openTown(page: Page, town: string, query = ""): Promise<void> {
  const scenario = new URLSearchParams(query).get("scenario") ?? "nj11-2026";
  await page.addInitScript((id) => sessionStorage.setItem("township-opened", id), scenario);
  await page.goto(`/${query}#/town/${encodeURIComponent(town)}`);
  await townIsStanding(page);
}

export async function townIsStanding(page: Page): Promise<void> {
  const wrapper = page.locator(".town-canvas-wrapper");
  await expect(wrapper).toBeVisible({ timeout: BOOT_MS });
  await expect(wrapper).toHaveAttribute("aria-busy", "false", { timeout: BOOT_MS });
  await expect(wrapper.locator("canvas").first()).toBeVisible();
  await expect(page.getByRole("group", { name: "The recording" })).toBeVisible();
  await expect(page.getByRole("slider", { name: "Place in the recording" })).toBeVisible();
}

export async function pause(page: Page): Promise<void> {
  const play = page.getByRole("button", { name: /^(?:Play|Pause|Play it again)$/ });
  if ((await play.getAttribute("aria-label")) === "Pause") await play.click();
  await expect(play).not.toHaveAttribute("aria-label", "Pause");
}

/** Events that have happened, as the slider tells it. */
export const position = (page: Page) => page.getByRole("slider", { name: "Place in the recording" }).getAttribute("aria-valuenow").then(Number);

/** Stop the recording where it begins. It plays while a test looks around, and
 *  on a slow machine whoever the test is about has gone to work by then. */
export async function backToStart(page: Page): Promise<void> {
  await pause(page);
  await page.getByRole("slider", { name: "Place in the recording" }).press("Home");
  await expect.poll(() => position(page)).toBe(0);
}

export async function toEnd(page: Page): Promise<number> {
  const slider = page.getByRole("slider", { name: "Place in the recording" });
  const duration = Number(await slider.getAttribute("aria-valuemax"));
  expect(duration, "the slider should know how long the recording is").toBeGreaterThan(0);
  await slider.focus();
  await slider.press("End");
  // Every day of it has to arrive first.
  await expect.poll(() => position(page), { timeout: BOOT_MS }).toBe(duration);
  return duration;
}

export async function fitsTheScreen(page: Page): Promise<void> {
  const size = await page.evaluate(() => ({ viewport: window.innerWidth, wide: Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) }));
  expect(size.wide, `the page is ${size.wide}px wide in a ${size.viewport}px viewport`).toBeLessThanOrEqual(size.viewport + 1);
}

export async function axeClean(page: Page, surface: string): Promise<void> {
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  expect(violations.map((v) => ({
    id: v.id, impact: v.impact, help: v.help, nodes: v.nodes.map((n) => ({ target: n.target.join(" "), failure: n.failureSummary })),
  })), `${surface} has accessibility violations`).toEqual([]);
}

const CORE_NOTICE = "Township is a simulation, not a poll. Its outputs do not measure real public opinion and must never be presented as if they do.";

/** A whole scenario served from the test itself. */
export async function stageScenario(page: Page, pkg: {
  scenario: Record<string, unknown> & { id: string };
  towns: Record<string, unknown>;
  events: unknown[];
}): Promise<void> {
  const { id } = pkg.scenario;
  const scenario = {
    decision_kind: "vote",
    undecided: { id: "undecided", label: "Undecided", color: "#C9C2B4" },
    total_rounds: 1,
    dates: { decision_day: "2027-03-02", prose: "A fixture vote." },
    responsible_use: {
      core_notice: CORE_NOTICE, residents_notice: "All residents are fictional composites.",
      subjects_notice: "This scenario is fictional.", outputs_notice: "Every output is an LLM artifact.",
    },
    ...pkg.scenario,
  };
  await page.route("**/demo/manifest.json", (r) => r.fulfill({ json: { default: id, scenarios: [id] } }));
  await page.route(`**/demo/${id}-scenario.json`, (r) => r.fulfill({ json: scenario }));
  await page.route(`**/demo/${id}-towns.json`, (r) => r.fulfill({ json: { towns: pkg.towns } }));
  await page.route(`**/demo/${id}.index.json`, (r) => r.fulfill({ status: 404, body: "" }));
  await page.route(`**/demo/${id}.json`, (r) => r.fulfill({ json: { events: pkg.events } }));
}
