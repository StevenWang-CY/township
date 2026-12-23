import { expect, test, type Page } from "@playwright/test";
import { BOOT_MS, openTown as openAnyTown, type Hooks } from "./helpers";

/**
 * Whoever holds the camera. A still never moves on its own; the story frames
 * people inside the part of the picture nothing covers; a visitor can take it
 * at any time and hand it back.
 */

async function openTown(page: Page, query = "") {
  await openAnyTown(page, "dover", query);
  await page.waitForFunction(() => ((window as unknown as Hooks).__town?.agents().length ?? 0) >= 2, null, { timeout: BOOT_MS });
}

const view = (page: Page) => page.evaluate(() => {
  const { __townshipScene: s } = window as unknown as Hooks;
  const cam = s.cameras.main;
  return { x: cam.scrollX, y: cam.scrollY, zoom: cam.zoom, mode: s.rig.mode };
});

for (const deviceScaleFactor of [1, 2]) {
  test.describe(`at ${deviceScaleFactor}x`, () => {
    test.use({ deviceScaleFactor, contextOptions: { reducedMotion: "no-preference" } });

    test("the canvas fills its box in whole device pixels, whatever its size", async ({ page }) => {
      await openTown(page, "?capture=1");
      const fits = () => page.evaluate(() => {
        const box = document.querySelector(".stage-canvas")!;
        const { canvas } = (window as unknown as Hooks).__townshipScene.game;
        const perTexel = (canvas.clientWidth * devicePixelRatio) / canvas.width;
        return {
          covers: Math.abs(canvas.clientWidth - box.clientWidth) <= 1 && Math.abs(canvas.clientHeight - box.clientHeight) <= 1,
          whole: Math.abs(perTexel - Math.round(perTexel)) < 0.01,
        };
      });
      await expect.poll(fits).toEqual({ covers: true, whole: true });
      // Putting the page away gives its room to the town.
      const before = await page.locator(".stage-canvas").evaluate((el) => el.clientWidth);
      await page.getByRole("button", { name: "Hide the page" }).click();
      await expect.poll(() => page.locator(".stage-canvas").evaluate((el) => el.clientWidth)).toBeGreaterThan(before + 200);
      await expect.poll(fits).toEqual({ covers: true, whole: true });
      await page.getByRole("button", { name: "Show the page" }).click();
      await expect.poll(fits).toEqual({ covers: true, whole: true });
    });

    test("a still holds through every automatic beat, and freezing stops a camera already moving", async ({ page }) => {
      await openTown(page, "?capture=1");
      const before = await page.evaluate(() => {
        const { __townshipScene: scene, __town: town } = window as unknown as Hooks;
        scene.resetCamera(true);
        const cam = scene.cameras.main;
        const at = { x: cam.scrollX, y: cam.scrollY, zoom: cam.zoom, mode: scene.rig.mode };
        const [a, b] = town.agents();
        town.triggerConversation(a, b);
        scene.playNewsBeat();
        scene.playOpinionShiftBeat(a);
        scene.watch(b, 2000);
        scene.playSimEndBeat();
        return at;
      });
      expect(before.mode).toBe("still");
      await page.waitForTimeout(900);
      expect(await view(page)).toEqual(before);

      await page.getByRole("button", { name: "Zoom in", exact: true }).press("Enter");
      const closer = await view(page);
      expect(closer.zoom).toBeGreaterThan(before.zoom);
      await page.evaluate(() => (window as unknown as Hooks).__town.freeze());
      await page.waitForTimeout(300);
      expect(await view(page)).toEqual(closer);
    });

    test("the story frames who is speaking, a visitor can look around, and hands it back", async ({ page }) => {
      await openTown(page);
      await page.evaluate(() => {
        const { story, goToStep, setSpeed } = (window as unknown as Hooks).__demoPlayer;
        setSpeed(4);
        goToStep(story!.steps.findIndex((s) => s.kind === "talk"));
      });
      // They walk there first, which without a graphics card takes a while.
      await expect(page.locator(".say--line")).toBeVisible({ timeout: 40_000 });
      await page.evaluate(() => (window as unknown as Hooks).__demoPlayer.setSpeed(1));
      // The card and its speaker are on screen, and the card is not on them.
      const layout = await page.evaluate(() => {
        const { __townshipScene: s } = window as unknown as Hooks;
        const stage = document.querySelector(".stage")!.getBoundingClientRect();
        const card = document.querySelector(".say--line")!.getBoundingClientRect();
        const talk = s.staging.staged()!;
        const people = talk.people.map((id) => { const b = s.agentSprites.get(id)!; return s.screenFromWorld(b.x, b.y); });
        return { stage, card, people: people.map((p) => ({ x: p.x + stage.left, y: p.y + stage.top })) };
      });
      expect(layout.card.left).toBeGreaterThanOrEqual(layout.stage.left);
      expect(layout.card.right).toBeLessThanOrEqual(layout.stage.right);
      expect(layout.card.top).toBeGreaterThanOrEqual(layout.stage.top);
      for (const p of layout.people) {
        expect(p.x).toBeGreaterThan(layout.stage.left);
        expect(p.x).toBeLessThan(layout.stage.right);
        expect(p.y).toBeLessThan(layout.stage.bottom);
      }

      expect((await view(page)).mode).toBe("story");
      const box = (await page.locator(".stage-canvas").boundingBox())!;
      await page.mouse.move(box.x + box.width / 2, box.y + box.height - 60);
      await page.mouse.down();
      await page.mouse.move(box.x + box.width / 2 - 140, box.y + box.height - 160, { steps: 6 });
      await page.mouse.up();
      expect((await view(page)).mode).toBe("free");
      await page.getByRole("button", { name: "Follow the story" }).click();
      await expect.poll(async () => (await view(page)).mode).toBe("story");
      await expect(page.getByRole("button", { name: "Follow the story" })).toHaveCount(0);
    });
  });
}
