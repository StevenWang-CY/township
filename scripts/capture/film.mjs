/**
 * The README's film: the replay of Dover, one frame at a time.
 *
 * The page's clock is ours, so every frame is exactly an eighth of a second
 * after the last, however long it takes to photograph. What is on screen is
 * the product directing itself: the day's card, people walking up to each
 * other, their own words, a mind changing, and the evening that follows.
 */
import { mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { newPage, openTown } from "./stage.mjs";

export const FPS = 8;
/** The picture alone, at exactly the size the README shows it. */
const SIZE = { width: 896, height: 560 };

/**
 * The cut: which steps of the story, from where, and for how long (story
 * time). `until` lets people get there first, off camera. Steps are found by
 * what they are, so a new recording needs at most new titles here.
 */
const CUT = [
  { find: (s) => s.kind === "card", from: 400, ms: 5400 },
  { find: (s) => s.kind === "talk" && s.title.startsWith("The number that kept Carlos awake"), until: ".say--line", ms: 12_000 },
  { find: (s) => s.kind === "turn" && s.agentId === "carlos-restrepo", from: 1200, ms: 5200 },
  // The quiet stretch before a day's last card, when the lamps come on.
  { find: (s, i, all) => i > 8 && s.kind === "pass" && all[i + 1]?.kind === "card", from: 0, ms: 6400 },
  // From their last few steps to the box, to see the paper go in.
  {
    find: (s) => s.kind === "vote" && s.eligible, ms: 5400,
    until: () => {
      const { polls, civic } = window.__townshipScene;
      const [who, at] = [polls.atBox, civic?.getVotingPlace()];
      return Boolean(who && at) && Math.hypot(who.x - at.x, who.y - at.y) < 26;
    },
  },
  { find: (s) => s.kind === "count", from: 700, ms: 5600 },
];

/** Run our clock until something is on the page, or is so in the town. */
async function until(page, what) {
  const come = () => (typeof what === "string" ? page.locator(what).count() : page.evaluate(what));
  for (let ms = 0; ms < 30_000; ms += 250) {
    if (await come()) return;
    await page.clock.runFor(250);
  }
  throw new Error(`film: this never came: ${what}`);
}

export async function film(b, origin, failures, dir) {
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  const page = await newPage(b, failures, { width: 1280, height: 800 });
  await page.clock.install();
  await openTown(page, origin, "dover");
  await page.addStyleTag({ content: `.stage { position: fixed !important; inset: 0 auto auto 0 !important; width: ${SIZE.width}px !important; height: ${SIZE.height}px !important; z-index: 999; } .stage-tools { display: none !important; }` });
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1500));

  let n = 0;
  for (const shot of CUT) {
    await page.evaluate(([find, from]) => {
      const { engine, story } = window.__demoPlayer;
      const at = story.steps.findIndex(new Function(`return ${find}`)());
      if (at < 0) throw new Error(`film: no such step: ${find}`);
      engine.seekToStep(at);
      engine.seekToTime(engine.timing.placed[at].start + from);
      engine.play();
    }, [String(shot.find), shot.from ?? 0]);
    await page.clock.runFor(500);
    if (shot.until) await until(page, shot.until);
    for (let ms = 0; ms < shot.ms; ms += 1000 / FPS) {
      await page.clock.runFor(1000 / FPS);
      await page.screenshot({ path: join(dir, `${String(n++).padStart(4, "0")}.png`), clip: { x: 0, y: 0, ...SIZE }, animations: "allow" });
    }
  }
  await page.context().close();
  return n;
}
