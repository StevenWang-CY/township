import { expect, test, type Page } from "@playwright/test";
import type { TownScene } from "../src/game/TownScene";
import { BOOT_MS, openTown } from "./helpers";

/**
 * Crowd contract on the recorded replay: residents walk axis-aligned routes,
 * cross asphalt only at crossings, never stand on the road or on top of
 * each other, and a seek re-derives the same seats and indoor state.
 */

interface CrowdStats {
  residents: number;
  walking: number;
  indoors: number;
  held: number;
  minPairDistance: number | null;
  closestPair: [string, string] | null;
  onRoad: string[];
  jaywalking: string[];
  positions: Record<string, { x: number; y: number; indoors: boolean }>;
}

interface TownApi {
  lastPaths: () => Array<{ from: { x: number; y: number }; path: Array<{ x: number; y: number }> }>;
  crowdStats: () => CrowdStats;
  snapshot: () => { agents: Record<string, { x: number; y: number; indoors?: boolean; spot?: string | null }> };
}

async function openDover(page: Page) {
  await openTown(page, "dover");
  await page.waitForFunction(() => {
    const api = (window as unknown as { __town?: { crowdStats?: () => CrowdStats } }).__town;
    return Boolean(api?.crowdStats && api.crowdStats().residents >= 4);
  }, null, { timeout: BOOT_MS });
}

async function stats(page: Page): Promise<CrowdStats> {
  return page.evaluate(() => (window as unknown as { __town: TownApi }).__town.crowdStats());
}

async function setSpeed(page: Page, wanted: string) {
  const button = page.locator('[aria-label^="How fast it plays"]');
  for (let i = 0; i < 6; i++) {
    const label = (await button.getAttribute("aria-label")) ?? "";
    if (label.includes(` ${wanted}`)) return;
    await button.click();
  }
}

test("replayed residents walk in straight legs and cross only at crossings", async ({ page }) => {
  await openDover(page);
  const play = page.getByRole("button", { name: /^(?:Play|Pause|Play it again)$/ });
  if ((await play.getAttribute("aria-label")) !== "Pause") await play.click();
  await setSpeed(page, "4×");

  // Half a minute of the town's life, however slowly this machine draws it.
  const samples: CrowdStats[] = [];
  for (const until = Date.now() + 30_000; Date.now() < until;) {
    samples.push(await stats(page));
    await page.waitForTimeout(500);
  }
  const paths = await page.evaluate(() => (window as unknown as { __town: TownApi }).__town.lastPaths());
  expect(paths.length, "the replay should have routed at least one walk").toBeGreaterThan(0);

  // Every leg is axis-aligned; only the final hop onto the exact spot may be short and oblique.
  const oblique: string[] = [];
  for (const { from, path } of paths) {
    let prev = from;
    path.forEach((p, i) => {
      const dx = Math.abs(p.x - prev.x);
      const dy = Math.abs(p.y - prev.y);
      const len = Math.hypot(dx, dy);
      const last = i === path.length - 1;
      if (dx > 0.5 && dy > 0.5 && !(last && len <= 12.5)) {
        oblique.push(`${prev.x},${prev.y}->${p.x},${p.y}`);
      }
      prev = p;
    });
  }
  expect(oblique, "diagonal walking legs").toEqual([]);

  // Nobody stands on asphalt, and walkers over asphalt are on a crossing.
  const standing = samples.flatMap((s) => s.onRoad);
  expect(standing, "residents standing on the road").toEqual([]);
  const jay = samples.flatMap((s) => s.jaywalking);
  expect(jay, "walkers on asphalt outside a crossing").toEqual([]);

  // Outdoor residents keep their distance: whoever ends up at a stranger's
  // elbow steps aside within the second. Two people talking choose their own.
  const crowded = samples.map((s) => (s.minPairDistance !== null && s.minPairDistance < 26 ? s.closestPair!.join(" and ") : null));
  const stayed = crowded.filter((pair, i) => pair !== null && pair === crowded[i - 1] && pair === crowded[i - 2]);
  expect(stayed, "residents who stay closer than 26 px").toEqual([]);
});

test("simultaneous arrivals start their routes while fading in", async ({ page }) => {
  // Exercise the full-motion branch explicitly: its old fade callback
  // left two visible arrivals idle on the same portal for 200ms.
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await openDover(page);
  const play = page.getByRole("button", { name: /^(?:Play|Pause|Play it again)$/ });
  if ((await play.getAttribute("aria-label")) === "Pause") await play.click();
  const before = await page.evaluate(() => {
    const scene = (window as unknown as { __townshipScene: TownScene }).__townshipScene;
    // A paused recording holds the town still. This is about the town.
    scene.setPace(1);
    scene.setWorldTime(7, 30);
    for (const [id, name, home] of [
      ["nancy-baker", "Nancy Baker", "parsippany"],
      ["chris-allen", "Chris Allen", "randolph"],
    ]) {
      scene.arriveResident({
        id, name, town: home, home_town: home, occupation: "Visitor",
        opinion: { candidate: "undecided", confidence: 0, reasoning: "", top_issues: [] },
        location: "Factory", current_activity: "idle", initials: name.split(" ").map((part) => part[0]).join(""),
        color: "#2DA8A8",
      }, "Factory");
    }
    const agents = scene.getReplaySnapshot().agents;
    return {
      reduced: matchMedia("(prefers-reduced-motion: reduce)").matches
        || document.documentElement.hasAttribute("data-reduced-motion"),
      visitors: [agents["nancy-baker"], agents["chris-allen"]],
    };
  });
  expect(before.reduced).toBe(false);
  expect(before.visitors.map((resident) => resident.activity)).toEqual(["walking", "walking"]);
  // Both newly reserved routes then make forward progress.
  await expect.poll(async () => page.evaluate(() => {
    const scene = (window as unknown as { __townshipScene: TownScene }).__townshipScene;
    const agents = scene.getReplaySnapshot().agents;
    return [agents["nancy-baker"].x, agents["chris-allen"].x];
  })).not.toEqual(before.visitors.map((resident) => resident.x));
});

test("seeking re-derives identical seats and indoor state", async ({ page }) => {
  await openDover(page);
  const play = page.getByRole("button", { name: /^(?:Play|Pause|Play it again)$/ });
  if ((await play.getAttribute("aria-label")) === "Pause") await play.click();
  const slider = page.getByRole("slider", { name: "Place in the recording" });
  const duration = Number(await slider.getAttribute("aria-valuemax"));
  expect(duration).toBeGreaterThan(0);

  // A seek re-derives reserved seats, which remain fixed while paused.
  // Observe across several resolver ticks to catch unwanted corrections:
  // TownScene resolves other overlaps every 200ms, so a single 150ms match
  // can occur entirely between ticks and would miss a lingering nudge.
  const settled = async () => {
    let last = JSON.stringify((await stats(page)).positions);
    let stableMs = 0;
    for (let i = 0; i < 40; i++) {
      await page.waitForTimeout(150);
      const now = JSON.stringify((await stats(page)).positions);
      stableMs = now === last ? stableMs + 150 : 0;
      if (stableMs >= 600) return;
      last = now;
    }
    throw new Error("Replay positions did not settle across three overlap-resolution ticks");
  };
  const seekTo = async (key: "End" | "Home") => {
    await slider.focus();
    await slider.press(key);
    await expect.poll(async () => Number(await slider.getAttribute("aria-valuenow")), { timeout: BOOT_MS })
      .toBe(key === "End" ? duration : 0);
    await settled();
  };
  await seekTo("End");
  const first = (await stats(page)).positions;
  // Reserved overflow seats must remain as stable as authored benches
  // while paused; a frame-timed correction must not keep moving them.
  await page.waitForTimeout(800);
  expect((await stats(page)).positions).toEqual(first);
  await seekTo("Home");
  await seekTo("End");
  const second = (await stats(page)).positions;
  expect(second).toEqual(first);
  // Someone is inside on results night at 19:00 (work/home) — the indoor
  // state must be part of what a seek re-derives.
  const snapshot = await page.evaluate(() => (window as unknown as { __town: TownApi }).__town.snapshot());
  for (const agent of Object.values(snapshot.agents)) {
    expect(typeof agent.indoors).toBe("boolean");
  }
});

/**
 * The map contract behind all of the above: in every shipped town, every
 * door, standing spot and edge portal reaches every other on pavement —
 * sidewalks, paths, lots and painted crossings — never over open asphalt
 * and never through a wall. A prop on a corner, a missing zebra or a
 * parapet one tile too long shows up here before it shows up as a resident
 * walking into traffic.
 */
const TOWNS: Array<[string, string]> = [
  ["nj11-2026", "dover"],
  ["nj11-2026", "montclair"],
  ["nj11-2026", "parsippany"],
  ["nj11-2026", "randolph"],
  ["millbrook-budget", "millbrook-village"],
  ["millbrook-budget", "harlow-crossing"],
];

for (const [scenario, town] of TOWNS) {
  test(`${town}: every door, spot and portal connects on pavement`, async ({ page }) => {
    await page.goto(`/?scenario=${scenario}#/town/${town}`);
    const wrapper = page.locator(".town-canvas-wrapper");
    await expect(wrapper).toHaveAttribute("aria-busy", "false", { timeout: BOOT_MS });
    await page.waitForFunction(() => {
      const api = (window as unknown as { __town?: { pavementAudit?: () => unknown } }).__town;
      return Boolean(api?.pavementAudit);
    }, null, { timeout: BOOT_MS });
    const audit = await page.evaluate(() => (window as unknown as {
      __town: { pavementAudit: () => { points: number; pairs: number; bad: Array<{ a: string; b: string; why: string }> } };
    }).__town.pavementAudit());
    expect(audit.points, "the town should expose doors, spots and portals").toBeGreaterThan(8);
    expect(audit.bad, "pairs that need the road or have no route").toEqual([]);
  });
}
