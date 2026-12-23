import { expect, test, type Page } from "@playwright/test";
import { openTown, pause, townIsStanding, watchErrors, type Hooks } from "./helpers";

/** Finding people, reading about them, and getting around with a keyboard. */

const openDover = (page: Page, query = "?capture=1") => openTown(page, "dover", query);

test("while a town plays the map is brought in, before anybody turns to it", async ({ page }) => {
  const sentFor: string[] = [];
  page.on("request", (request) => { sentFor.push(request.url()); });
  await openDover(page);
  await expect.poll(() => sentFor.some((url) => /\/overworld@2x\.png$/.test(url)), { timeout: 20_000 }).toBe(true);
  await expect.poll(() => sentFor.some((url) => /\/DistrictMap-[^/]*\.js$/.test(url))).toBe(true);
  await expect(page).toHaveURL(/#\/town\/dover$/);
});

test("anyone in town can be found by name or by what they do", async ({ page }) => {
  await openDover(page);
  await page.getByRole("tab", { name: "Residents", exact: true }).click();
  const panel = page.getByRole("tabpanel", { name: "Residents" });
  const search = page.getByRole("searchbox", { name: "Find a resident" });
  await expect(panel.getByRole("button", { name: /Carlos Restrepo/ })).toBeVisible();
  await search.fill("carlos restaurant");
  await expect(panel.getByRole("button", { name: /Carlos Restrepo/ })).toBeVisible();
  await expect(panel.getByRole("button", { name: /Sofia Ramirez/ })).toHaveCount(0);
  // Accents are not required to find a neighbor who has one.
  await search.fill("gomez");
  await expect(panel.locator(".resident-card")).toHaveCount(1);
  await expect(panel.locator(".resident-card")).toContainText("Gómez");
  await search.fill("no resident has this name");
  await expect(panel.getByText("Nobody like that in Dover")).toBeVisible();
  await panel.getByRole("button", { name: "Clear search" }).click();
  await expect(search).toBeFocused();
  await expect(search).toHaveValue("");
  await expect(panel.getByRole("button", { name: /Carlos Restrepo/ })).toBeVisible();
});

test("a resident's page opens beside the town, can be followed, and closes back to the list", async ({ page }) => {
  await openDover(page);
  await page.getByRole("tab", { name: "Residents", exact: true }).click();
  await page.getByRole("button", { name: /Carlos Restrepo/ }).click();
  const about = page.getByRole("article", { name: "Carlos Restrepo" });
  await expect(about).toBeVisible();
  await expect(page.getByRole("tab")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(about).toHaveCount(0);
  await expect(page.getByRole("tab", { name: "Residents", exact: true })).toHaveAttribute("aria-selected", "true");
});

test("someone in the street answers a tap, but never one meant for what lies over them", async ({ page }) => {
  await openDover(page);
  // Stopped at midday, when people are out. Played, it would send somebody home
  // between one tap and the next.
  await pause(page);
  await page.evaluate(() => (window as unknown as Hooks).__demoPlayer.seekTo(300));
  const found = await page.waitForFunction(() => {
    const { __townshipScene: scene } = window as unknown as Hooks;
    const stage = document.querySelector(".stage")!.getBoundingClientRect();
    for (const [id, b] of scene.agentSprites) {
      if (b.isIndoors() || !b.visible || b.isWalking()) continue;
      const p = scene.screenFromWorld(b.x, b.y - 14);
      const at = { x: stage.left + p.x, y: stage.top + p.y };
      if (document.elementFromPoint(at.x, at.y)?.tagName === "CANVAS") return { id, name: b.agentName, ...at };
    }
    return null;
  }, null, { timeout: 20_000 });
  const someone = (await found.jsonValue())!;
  const about = page.getByRole("article", { name: someone.name });
  await page.evaluate(({ x, y }) => {
    const over = Object.assign(document.createElement("button"), { id: "over", textContent: "Over them" });
    Object.assign(over.style, { position: "fixed", left: `${x - 30}px`, top: `${y - 20}px`, width: "60px", height: "40px", zIndex: "99" });
    document.body.append(over);
  }, someone);
  await page.mouse.click(someone.x, someone.y);
  await page.waitForTimeout(300);
  await expect(page.getByRole("tab", { name: "Story" })).toBeVisible();
  await expect(about).toHaveCount(0);

  await page.evaluate(() => document.getElementById("over")!.remove());
  await page.mouse.click(someone.x, someone.y);
  await expect(about).toBeVisible();
});

test("on a phone, tapping someone brings their page up to be read", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openDover(page);
  const sheet = page.locator(".bottom-sheet");
  await expect(sheet).toHaveClass(/bottom-sheet--snap-0/);
  await page.evaluate(() => (window as unknown as Hooks).__townshipScene.events.emit("agent-clicked", "carlos-restrepo"));
  await expect(page.getByRole("article", { name: "Carlos Restrepo" })).toBeVisible();
  await expect(sheet).toHaveClass(/bottom-sheet--snap-1/);
});

test("the page's tabs and the skip link work from the keyboard without changing the route", async ({ page }) => {
  await openDover(page, "");
  const story = page.getByRole("tab", { name: "Story", exact: true });
  await expect(story).toHaveAttribute("aria-selected", "true");
  await story.focus();
  await story.press("ArrowRight");
  await expect(page.getByRole("tab", { name: "Residents", exact: true })).toBeFocused();
  await expect(page.getByRole("tabpanel", { name: "Residents", exact: true })).toBeVisible();
  await page.keyboard.press("End");
  await expect(page.getByRole("tab", { name: "Today", exact: true })).toBeFocused();
  await expect(page.getByRole("tabpanel", { name: "Today", exact: true })).toBeVisible();
  const skip = page.getByRole("link", { name: "Skip to main content" });
  await skip.focus();
  await skip.press("Enter");
  await expect(page.locator("main")).toBeFocused();
  await expect(page).toHaveURL(/#\/town\/dover$/);
});

test("leaving a town and coming back, or changing a preference, keeps the same picture running", async ({ page }) => {
  const errors = watchErrors(page);
  await openDover(page);
  const canvas = await page.locator(".town-canvas-wrapper canvas").first().elementHandle();
  for (const name of ["Zoom in", "Zoom out", "The whole town"]) await page.getByRole("button", { name, exact: true }).press("Enter");
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.getByRole("checkbox", { name: "Reduced motion", exact: true }).check();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Settings", exact: true })).toBeFocused();
  expect(await canvas?.evaluate((el) => el.isConnected)).toBe(true);

  // The ledger and back: the town was asleep, not gone.
  await page.getByRole("link", { name: "Ledger", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1 })).not.toHaveText("Dover");
  expect(await canvas?.evaluate((el) => el.isConnected)).toBe(false);
  await page.getByRole("link", { name: "Town", exact: true }).click();
  await townIsStanding(page);
  expect(await canvas?.evaluate((el) => el.isConnected)).toBe(true);
  expect(errors).toEqual([]);
});

test("on a phone the town, its controls and the sheet share the screen without overlapping", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openDover(page);
  const controls = (await page.getByRole("group", { name: "Town camera" }).boundingBox())!;
  const sheet = (await page.locator(".bottom-sheet").boundingBox())!;
  expect(controls.y + controls.height).toBeLessThanOrEqual(sheet.y);
  const size = await page.evaluate(() => ({ w: document.documentElement.scrollWidth, h: document.documentElement.scrollHeight, viewport: window.innerHeight }));
  expect(size.w).toBeLessThanOrEqual(390);
  expect(size.h).toBeLessThanOrEqual(size.viewport + 1);
});
