/**
 * Visual baselines for the surfaces that carry the product's look. They run
 * only inside the Playwright container (fonts and GPU rasterisation differ
 * per machine), gated by VISUAL=1:
 *
 *   npm run test:visual            # compare against e2e/__snapshots__
 *   npm run test:visual:update     # regenerate baselines (Docker only)
 *
 * See docs/media/README.md for the docker one-liner. Chrome at 1× and 2×.
 */
import { expect, test, type Page } from "@playwright/test";
import { BOOT_MS, openTown, toEnd, type Hooks } from "./helpers";

test.skip(process.env.VISUAL !== "1", "visual baselines run inside the Playwright image (VISUAL=1)");

const PAGE = { maxDiffPixelRatio: 0.01 };
const PICTURE = { maxDiffPixelRatio: 0.02 };

/** Past the card with the date on it, which lies over the whole town. */
async function pastTheCard(page: Page) {
  await page.waitForFunction(() => {
    const { engine } = (window as unknown as Hooks).__demoPlayer;
    const open = engine.timing?.placed.find((p) => p.step.kind === "pass");
    if (open) engine.seekToTime(open.start + 600);
    return Boolean(open);
  }, null, { timeout: BOOT_MS });
  await expect(page.locator(".day-card")).toHaveCount(0);
}

/** The town at an hour, everybody seated and nothing moving. */
async function still(page: Page, hour: number) {
  await page.evaluate((h) => {
    const { __town: town, __demoPlayer: player } = window as unknown as Hooks;
    player.pause();
    town.setWeather("clear");
    town.setWorldTime(h, 0);
  }, hour);
  await page.waitForTimeout(900);
  await page.evaluate(() => (window as unknown as Hooks).__town.freeze());
  await page.waitForTimeout(300);
}

for (const [name, hour] of [["day", 14], ["night", 21]] as const) {
  test(`the town by ${name}`, async ({ page }) => {
    await openTown(page, "dover", "?capture=1");
    await pastTheCard(page);
    await still(page, hour);
    await expect(page).toHaveScreenshot(`town-${name}.png`, PICTURE);
  });
}

test("the town on a phone", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openTown(page, "dover", "?capture=1");
  await pastTheCard(page);
  await still(page, 14);
  await expect(page).toHaveScreenshot("town-phone.png", PICTURE);
});

test("the count, and the ledger once it is in", async ({ page }) => {
  await openTown(page, "dover", "?capture=1");
  await toEnd(page);
  await page.locator(".results-overlay").waitFor({ timeout: BOOT_MS });
  await still(page, 19);
  await expect(page).toHaveScreenshot("results.png", PICTURE);
  await page.keyboard.press("Escape");
  await page.getByRole("link", { name: "Ledger", exact: true }).click();
  await page.locator(".lg-river").waitFor({ timeout: BOOT_MS });
  await page.waitForTimeout(900);
  await expect(page).toHaveScreenshot("ledger-end.png", PAGE);
});

test("the map", async ({ page }) => {
  await page.goto("/#/map");
  await page.locator(".atlas-site").first().waitFor({ timeout: BOOT_MS });
  await page.waitForTimeout(1500);
  await expect(page).toHaveScreenshot("atlas.png", PAGE);
});
