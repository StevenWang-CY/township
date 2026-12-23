import { expect, test, type Page } from "@playwright/test";
import { axeClean, BOOT_MS, fitsTheScreen, openTown, stageScenario, toEnd, townIsStanding, watchErrors, type Hooks } from "./helpers";

/**
 * The hosted site as a visitor finds it: every page, with a keyboard, on a
 * phone, without a server behind it, and always saying what it is.
 */

async function openMap(page: Page, scenario?: string) {
  await page.goto(`/${scenario ? `?scenario=${encodeURIComponent(scenario)}` : ""}#/map`);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.locator(".atlas-site").first()).toBeVisible();
  await expect(postcards(page).first()).toBeVisible();
}

const postcards = (page: Page) => page.getByRole("region", { name: "Postcards" }).getByRole("article");
const goTo = (page: Page, town: string) => postcards(page).filter({ has: page.getByRole("heading", { name: town }) }).getByRole("button", { name: /^Go to/ });

/** Requests to a server this site does not have. */
function watchApi(page: Page): string[] {
  const asked: string[] = [];
  page.on("request", (r) => { if (new URL(r.url()).pathname.startsWith("/api/")) asked.push(r.url()); });
  return asked;
}

test("the disclosure stays visible and says where the recording came from", async ({ page }) => {
  await openMap(page, "millbrook-budget");
  const disclosure = page.getByRole("complementary", { name: "About this simulation" });
  await expect(disclosure).toBeVisible();
  await expect(disclosure).toContainText("Township is a simulation, not a poll");
  // Nothing dismisses it.
  await expect(disclosure.getByRole("button")).toHaveCount(0);
  await disclosure.getByText("What that means").click();
  await expect(disclosure).toContainText("The residents, towns, and local history are fictional composites");
  await expect(disclosure.getByRole("link", { name: "Read the responsible-use policy" })).toBeVisible();

  const provenance = page.getByRole("note");
  await expect(provenance).toContainText("a recording of a simulation");
  await expect(provenance).not.toContainText("Claude");
  const notices = await page.evaluate(() => fetch("./legal/THIRD_PARTY_NOTICES.md").then((r) => r.text()));
  for (const name of ["Phaser", "React Router DOM", "Newsreader", "Inter"]) expect(notices).toContain(name);
});

test("an incomplete scenario is refused, never patched with another one's facts", async ({ page }) => {
  await page.route("**/demo/manifest.json", (r) => r.fulfill({ json: { default: "incomplete", scenarios: ["incomplete"] } }));
  // No responsible_use: a scenario may not be shown without its disclosure.
  await page.route("**/demo/incomplete-scenario.json", (r) => r.fulfill({
    json: {
      id: "incomplete", title: "Incomplete Fixture", question: "Should this invalid package render?", decision_kind: "vote",
      options: [{ id: "injected", name: "Injected Candidate", label: "Injected", color: "#123456" }],
      undecided: { id: "undecided", label: "Undecided", color: "#cccccc" },
      towns: [{ id: "injected-town", name: "Injected Town", tagline: "Should stay hidden", color: "#654321" }],
      total_rounds: 1, dates: { decision_day: "2027-01-01", prose: "A fixture date." },
    },
  }));
  await page.goto("/#/");
  const alert = page.getByRole("alert");
  await expect(alert).toContainText("Township could not open");
  await expect(alert).toContainText("Nothing has been made up in its place");
  await expect(page.getByText("Injected Candidate")).toHaveCount(0);
  await expect(page.getByText("Injected Town", { exact: true })).toHaveCount(0);
});

test("a wrong address leads to the front door, and a town's address to its own scenario", async ({ page }) => {
  for (const nowhere of ["#/nowhere", "#/town", "#/town/atlantis", "?scenario=nj11-2026#/town/harlow-crossing"]) {
    await page.goto(`/${nowhere}`);
    await expect(page.getByRole("region", { name: "Dover: how this begins" }), nowhere).toBeVisible({ timeout: BOOT_MS });
    await page.goto("about:blank");
  }
  await page.goto("/#/town/harlow-crossing");
  await expect(page.getByRole("region", { name: "Harlow Crossing: how this begins" })).toBeVisible({ timeout: BOOT_MS });
  expect(new URL(page.url()).searchParams.get("scenario")).toBe("millbrook-budget");
});

test("a page whose file is gone says so, and the rest of the site goes on", async ({ page }) => {
  // The first visit after the site was published again: the old files are not there.
  await page.addInitScript(() => sessionStorage.setItem("township-started-over", String(Date.now())));
  await openTown(page, "dover");
  await page.route(/assets\/DistrictMap-.*\.js/, (route) => route.fulfill({ status: 404 }));
  await page.getByRole("link", { name: "Map", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("This page could not be opened.");
  await expect(page.getByRole("button", { name: "Load it again" })).toBeVisible();
  await page.getByRole("link", { name: "Town", exact: true }).click();
  await townIsStanding(page);
});

test("a scenario may reuse another one's ids and inherits none of its maps, faces or clothes", async ({ page }) => {
  const leaked: string[] = [];
  page.on("request", (r) => { if (/\/assets\/maps\/dover/.test(new URL(r.url()).pathname)) leaked.push(r.url()); });
  await stageScenario(page, {
    scenario: {
      id: "harbor-choice", title: "The Harbor Choice", question: "How should Harbor Point renew its waterfront?",
      options: [{ id: "restore", name: "Restore the Pier", label: "Restore", color: "#397C78" }, { id: "retreat", name: "Managed Retreat", label: "Retreat", color: "#9B6741" }],
      towns: [{ id: "dover", name: "Harbor Point", tagline: "Where the marsh meets Main Street", color: "#397C78", population: 2400 }],
    },
    towns: {
      dover: {
        name: "Harbor Point", tagline: "Where the marsh meets Main Street", accent_color: "#397C78",
        landmarks: [
          { name: "Tidal Creek", x: 0, y: 90, width: 1200, height: 80, type: "water", color: "#76AAB0" },
          { name: "Harbor Hall", x: 500, y: 220, width: 170, height: 120, type: "building", color: "#C7A774" },
          { name: "Marsh Green", x: 220, y: 500, width: 240, height: 150, type: "park", color: "#759B68" },
          { name: "Causeway", x: 100, y: 390, width: 1000, height: 34, type: "road", color: "#A58A69" },
        ],
      },
    },
    events: [{
      type: "simulation_started", towns: ["dover"],
      agents: [{
        id: "carlos-restrepo", name: "Mara Lee", town: "dover", occupation: "Harbormaster", location: "Harbor Hall", current_activity: "idle", initials: "ML", color: "#397C78",
        opinion: { candidate: "undecided", confidence: 40, reasoning: "Listening first.", top_issues: ["flooding"] },
      }],
    }],
  });
  await openTown(page, "dover", "?scenario=harbor-choice");
  await expect(page.getByRole("heading", { level: 1, name: "Harbor Point" })).toBeVisible();
  const seen = () => page.evaluate(() => {
    const { __town: town, __townshipScene: scene } = window as unknown as Hooks;
    return { map: town.mapMode(), places: scene.getMiniMapData().landmarks.map((l) => l.name), people: [...scene.agentSprites.keys()] };
  });
  await expect.poll(seen).toEqual({ map: "procedural", places: ["Tidal Creek", "Harbor Hall", "Marsh Green", "Causeway"], people: ["carlos-restrepo"] });
  expect(leaked).toEqual([]);
});

test("every town is on the map, and choosing one goes there", async ({ page }) => {
  const errors = watchErrors(page);
  const api = watchApi(page);
  await openMap(page);
  await expect(page.locator(".atlas-site")).toHaveCount(4);
  await expect(postcards(page)).toHaveCount(4);
  await expect(page.getByText("The NJ-11 Special Election", { exact: true }).first()).toBeVisible();
  await goTo(page, "Dover").click();
  await expect(page).toHaveURL(/#\/town\/dover$/);
  await expect(page).toHaveTitle("Dover · Township");
  await expect(page.getByRole("heading", { level: 1, name: "Dover" })).toBeVisible();
  await townIsStanding(page);
  expect(errors).toEqual([]);
  expect(api).toEqual([]);
});

test("Millbrook has its own towns, and its own places in them", async ({ page }) => {
  await openMap(page, "millbrook-budget");
  await expect(page.getByText("The Millbrook Surplus").first()).toBeVisible();
  await expect(postcards(page)).toHaveCount(2);
  await expect(goTo(page, "Harlow Crossing")).toBeVisible();
  await goTo(page, "Millbrook Village").click();
  await expect(page).toHaveURL(/\?scenario=millbrook-budget#\/town\/millbrook-village$/);
  await townIsStanding(page);
  await expect.poll(() => page.evaluate(() => (window as unknown as Hooks).__townshipScene.getMiniMapData().landmarks.map((l) => l.name)))
    .toEqual(expect.arrayContaining(["Stillwater River", "Harrow Mill Ruins", "Millbrook Town Hall"]));
});

test("a keyboard finds a town on the map and walks in", async ({ page }) => {
  await openMap(page);
  for (const role of ["banner", "navigation", "main"] as const) await expect(page.getByRole(role).first()).toBeVisible();
  const dover = page.locator('.atlas-site[aria-label^="Dover"]');
  await dover.focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/#\/town\/dover$/);
  await townIsStanding(page);
});

test("display settings work without an account and are not kept", async ({ page }) => {
  await openMap(page);
  const settings = page.getByRole("button", { name: "Settings" });
  await expect(settings).toHaveAttribute("aria-expanded", "false");
  await settings.click();
  const panel = page.getByRole("dialog", { name: "Settings" });
  await panel.getByLabel("Reduced motion").check();
  await expect(page.locator("html")).toHaveAttribute("data-reduced-motion", "true");
  await panel.getByLabel("High contrast").check();
  await expect(page.locator("html")).toHaveClass(/high-contrast/);
  expect(await page.evaluate(() => localStorage.getItem("township-user-profile"))).toBeNull();
  await page.keyboard.press("Escape");
  await expect(panel).toBeHidden();
  await expect(settings).toBeFocused();
});

test("the journal says plainly that a recording keeps none, and asks no server", async ({ page }) => {
  const api = watchApi(page);
  await openMap(page);
  const opener = page.getByRole("button", { name: "Journal" });
  await opener.click();
  const journal = page.getByRole("dialog", { name: "Journal" });
  await expect(journal.getByText("A recording keeps no journal")).toBeVisible();
  await expect(journal.getByRole("link", { name: "Run Township on your own computer" })).toBeVisible();
  await expect(journal.getByRole("button", { name: "Close the journal" })).toBeFocused();
  await axeClean(page, "the journal");
  await page.keyboard.press("Escape");
  await expect(journal).toBeHidden();
  await expect(opener).toBeFocused();
  expect(api).toEqual([]);
});

test("a new neighbor introduces themselves with the keyboard alone, in the scenario's own words", async ({ page }) => {
  await page.goto("/?scenario=millbrook-budget#/onboarding");
  await expect(page.getByRole("heading", { level: 1, name: "A new neighbor" })).toBeVisible();
  for (const party of ["Democrat", "Republican"]) await expect(page.getByText(party, { exact: true })).toHaveCount(0);

  await page.getByLabel("Your name").fill("Alex Rivera");
  const choose = async (name: string | RegExp) => {
    const option = page.getByRole("radio", { name });
    await option.focus();
    await option.press("Space");
    await expect(option).toBeChecked();
  };
  await choose(/Harlow Crossing/);
  await choose("Fix It First");
  await page.getByLabel("What do you care about?").fill("Bridge safety, school buses");
  await page.getByLabel("In your own words").fill("I commute across the bridge and want to hear the tradeoffs.");
  await axeClean(page, "arriving in town");
  const enter = page.getByRole("button", { name: "Move to Harlow Crossing" });
  await enter.focus();
  await enter.press("Enter");
  await expect(page).toHaveURL(/\?scenario=millbrook-budget#\/town\/harlow-crossing$/);
  await expect(page.getByRole("heading", { level: 1, name: "Harlow Crossing" })).toBeVisible();
});

/* ── Accessible, everywhere ───────────────────────────────── */

test("the map passes WCAG A and AA", async ({ page }) => {
  await openMap(page);
  await axeClean(page, "the map");
});

test("the town passes WCAG A and AA on every tab, a person's page, and what it opens", async ({ page }) => {
  await openTown(page, "dover");
  await toEnd(page);
  await axeClean(page, "the results");
  await page.keyboard.press("Escape");
  for (const tab of ["Story", "Residents", "Today"]) {
    await page.getByRole("tab", { name: tab }).click();
    await axeClean(page, `the town's ${tab} tab`);
  }
  await page.getByRole("tab", { name: "Residents" }).click();
  await page.getByRole("button", { name: /Carlos Restrepo/ }).first().click();
  await expect(page.getByRole("article", { name: "Carlos Restrepo" })).toBeVisible();
  await axeClean(page, "a person's page");
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "What to watch" }).click();
  await axeClean(page, "what to watch");
});

test("the title page passes WCAG A and AA", async ({ page }) => {
  await page.goto("/#/town/dover");
  await expect(page.getByRole("region", { name: "Dover: how this begins" })).toBeVisible({ timeout: 30_000 });
  await axeClean(page, "the title page");
});

/* ── Small screens ────────────────────────────────────────── */

for (const [width, height] of [[360, 780], [390, 844]] as const) {
  test(`at ${width}px the town, its people and the map fit the screen`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await openMap(page);
    await fitsTheScreen(page);
    await openTown(page, "dover", "?capture=1");
    await fitsTheScreen(page);
    // The page is a sheet: a strip at first, the whole screen when wanted.
    const handle = page.getByRole("button", { name: /^(?:Open|Fold) the page/ });
    await handle.click();
    await handle.click();
    await expect(page.locator(".bottom-sheet--snap-2")).toBeVisible();
    await page.getByRole("tab", { name: "Residents" }).click();
    const someone = page.locator("button.resident-card").first();
    await expect(someone).toBeVisible({ timeout: 15_000 });
    await fitsTheScreen(page);
    await someone.click();
    const about = page.getByRole("article").first();
    await expect(about).toBeVisible();
    const box = (await about.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(-1);
    expect(box.x + box.width).toBeLessThanOrEqual(width + 1);
    await fitsTheScreen(page);
    // Nothing on the page hides behind the strip that plays the recording.
    const { main, strip } = await page.evaluate(() => ({
      main: document.querySelector("main")!.getBoundingClientRect().bottom, strip: document.querySelector(".almanac")!.getBoundingClientRect().top,
    }));
    expect(main).toBeLessThanOrEqual(strip + 1);
  });
}
