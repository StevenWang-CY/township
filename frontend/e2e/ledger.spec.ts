import { expect, test, type Page } from "@playwright/test";
import { axeClean, BOOT_MS, fitsTheScreen, toEnd, watchErrors } from "./helpers";

/**
 * The two pages for people who want the evidence: the ledger, which says how
 * a district made up its mind, and the news, which says how people took it.
 */

async function openLedger(page: Page, query = "", who = "") {
  await page.goto(`/${query}#/dashboard${who && `?who=${who}`}`);
  await expect(days(page)).toBeVisible({ timeout: BOOT_MS });
}

const days = (page: Page) => page.getByRole("slider", { name: "Day this page shows" });
const standing = (page: Page) => page.locator(".ledger-standing");

/** Residents per answer, as the river's labels count them. */
const counted = (page: Page) => page.locator("[data-stance-id]").evaluateAll((labels) =>
  Object.fromEntries(labels.map((l) => [l.getAttribute("data-stance-id"), Number(l.getAttribute("data-stance-count"))])));

/** The same, folded straight from the recording's own events. */
const recorded = (page: Page, untilDay: number) => page.evaluate(async (untilDay) => {
  const { events } = await fetch("./demo/nj11-2026--campaign.json").then((r) => r.json());
  const stance = new Map<string, string>();
  for (const e of events) {
    if (e.type === "round_started" && e.day > untilDay) break;
    if (e.type === "simulation_started") for (const a of e.agents) stance.set(a.id, a.opinion.candidate);
    if (e.type === "opinion_changed") stance.set(e.agent_id, e.new_opinion.candidate);
  }
  const out: Record<string, number> = {};
  for (const s of stance.values()) out[s] = (out[s] ?? 0) + 1;
  return out;
}, untilDay);

test("the river counts every resident, on any day, exactly as the recording does", async ({ page }) => {
  const errors = watchErrors(page);
  await openLedger(page);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Who should represent New Jersey");
  await toEnd(page);
  await expect(standing(page)).toHaveText("On April 16, 64 of the 84 residents voted: 46 for Mejia, 17 for Hathaway and one for Bond. The other 20 did not.");
  await expect.poll(() => counted(page)).toMatchObject(await recorded(page, 22));

  // The river is also the page's calendar.
  await days(page).focus();
  await page.keyboard.press("Home");
  await expect(standing(page)).toContainText("On day one,");
  await expect.poll(() => counted(page)).toMatchObject(await recorded(page, 1));
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  await expect(days(page)).toHaveAttribute("aria-valuetext", /^Sunday, March 29: /);
  const third = await recorded(page, 3);
  await expect.poll(() => counted(page)).toMatchObject(third);
  expect(Object.values(third).reduce((a, b) => a + b, 0)).toBe(84);
  expect(errors).toEqual([]);
});

test("the ledger can be read through one resident, by link and by name", async ({ page }) => {
  await openLedger(page, "", "tom-kowalski");
  await toEnd(page);
  const bar = page.getByRole("status").filter({ hasText: "Tom Kowalski" });
  await expect(bar).toContainText("undecided then Hathaway then undecided then Mejia");
  await expect(page.getByText("Every thread the record ties to Tom Kowalski.")).toBeVisible();
  await bar.getByRole("button", { name: "Show everyone" }).click();
  await expect(bar).toHaveCount(0);
  await page.getByRole("combobox", { name: "Follow" }).selectOption({ label: "Jordan Williams" });
  await expect(page).toHaveURL(/who=jordan-williams/);
});

test("the news hears everybody who was asked, word for word, wherever the playhead stands", async ({ page }) => {
  const errors = watchErrors(page);
  const asked: string[] = [];
  page.on("request", (r) => { if (new URL(r.url()).pathname.startsWith("/api/")) asked.push(r.url()); });
  await page.goto("/#/gods-view");
  await expect(page.getByRole("heading", { level: 1, name: "The news" })).toBeVisible({ timeout: BOOT_MS });
  const shelf = page.getByRole("navigation", { name: "What reached town" });
  await expect(shelf.getByRole("button")).toHaveCount(9, { timeout: BOOT_MS });
  await shelf.getByRole("button", { name: /ICE Enforcement Increases/ }).click();
  await expect(page).toHaveURL(/news=ice-enforcement/);
  const people = page.getByRole("radiogroup", { name: "Whose words to read" }).getByRole("radio");
  await expect(people).toHaveCount(13);

  const speaker = page.locator(".wi-said-who b");
  const first = await speaker.textContent();
  await page.getByRole("radio", { checked: true }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(speaker).not.toHaveText(first ?? "");
  await expect(page.getByRole("radio", { checked: true })).toBeFocused();

  // Letter for letter what the recording holds, typography aside.
  const letters = (s: string) => s.replace(/[^\p{L}\p{N}]/gu, "");
  const said = letters(await page.locator(".wi-said-words").innerText());
  const kept = await page.evaluate(async () => {
    const { events } = await fetch("./demo/nj11-2026--campaign.json").then((r) => r.json());
    return events.filter((e: { type: string }) => e.type === "news_reaction").map((e: { reaction: { reasoning: string } }) => e.reaction.reasoning);
  });
  expect(kept.map(letters)).toContain(said);
  await expect(page.getByText("These are made up, and nobody in this recording has heard them.")).toBeVisible();
  expect(asked).toEqual([]);
  expect(errors).toEqual([]);
});

test("the ledger and the news pass WCAG A and AA", async ({ page }) => {
  await openLedger(page);
  await axeClean(page, "the ledger at the start");
  await toEnd(page);
  await page.getByRole("button", { name: "By person" }).click();
  await axeClean(page, "the ledger at the end");
  await page.goto("/#/gods-view?news=aca-subsidies");
  await expect(page.getByRole("radio").first()).toBeVisible({ timeout: BOOT_MS });
  await axeClean(page, "The news");
});

for (const width of [390, 820, 1280]) {
  test(`at ${width}px the ledger and the news fit the screen`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const inside = () => page.locator("main").evaluate((m) => m.scrollWidth <= m.clientWidth);
    await openLedger(page, "", "tom-kowalski");
    await toEnd(page);
    await fitsTheScreen(page);
    expect(await inside()).toBe(true);
    await page.goto("/#/gods-view");
    await expect(page.getByRole("radio").first()).toBeVisible({ timeout: BOOT_MS });
    await fitsTheScreen(page);
    expect(await inside()).toBe(true);
  });
}
