import { expect, test, type Page } from "@playwright/test";
import type { SimulationEvent } from "../src/types/messages";
import { BOOT_MS, keepBack, openTown, pause, position, stageScenario, toEnd, townIsStanding, type Hooks } from "./helpers";

/**
 * Playing a recording: the opening, the story as it is told, moving through
 * it, and the promise underneath, that wherever you stand is exactly what
 * the record says.
 */

const LIVE_WINDOW = 500;

test("a first visit opens on the town's title page, and the story begins when it is turned", async ({ page }) => {
  await page.goto("/#/town/dover");
  const title = page.getByRole("region", { name: "Dover: how this begins" });
  await expect(title).toBeVisible();
  await expect(title.getByRole("list", { name: "Who this is about" }).getByRole("listitem")).not.toHaveCount(0);
  // The other towns have covers too, and nothing starts by looking at them.
  await title.getByRole("navigation", { name: "Towns" }).getByRole("link", { name: "Montclair" }).click();
  await expect(page.getByRole("region", { name: "Montclair: how this begins" })).toBeVisible();
  await page.goBack();
  await expect(title).toBeVisible();
  // With reduced motion nothing turns by itself.
  await expect(page.getByRole("button", { name: "Play", exact: true })).toBeVisible();
  expect(await position(page)).toBe(0);

  await title.getByRole("button", { name: "Begin", exact: true }).click();
  await expect(title).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Pause", exact: true })).toBeVisible();
  await expect.poll(() => position(page)).toBeGreaterThan(0);
  // It is only shown once.
  await page.reload();
  await townIsStanding(page);
  await expect(title).toHaveCount(0);
});

test("the whole of a title page is in the window: a small phone, a phone on its side, a low laptop", async ({ page }) => {
  await page.goto("/#/town/dover");
  const title = page.getByRole("region", { name: "Dover: how this begins" });
  await expect(title.getByRole("button", { name: "Begin", exact: true })).toBeEnabled({ timeout: BOOT_MS });
  for (const [width, height] of [[360, 640], [390, 844], [667, 375], [844, 390], [1024, 600], [1366, 650]]) {
    await page.setViewportSize({ width, height });
    await expect.poll(() => title.evaluate((el) => el.scrollHeight - el.clientHeight), { message: `out of sight at ${width} by ${height}` }).toBeLessThanOrEqual(0);
  }
});

for (const [device, viewport] of [["computer", { width: 1280, height: 800 }], ["phone", { width: 390, height: 844 }]] as const) {
  test(`on a slow line the title page is set once, and nothing on it moves (${device})`, async ({ page }) => {
    await page.setViewportSize(viewport);
    const letStory = await keepBack(page, /campaign\.story\.dover\.json$/);
    const letDay = await keepBack(page, /campaign\.d00\.json$/);
    const letMap = await keepBack(page, /overworld-sites\.json$/);
    const letGame = await keepBack(page, /\/engine-[^/]*\.js$/);
    await page.goto("/#/town/dover");
    // Until its story is here there is the mark, and not half a title page.
    const title = page.getByRole("region", { name: "Dover: how this begins" });
    await expect(page.getByText("Opening the page…")).toBeVisible();
    await expect(page.getByText("Opening the recording…")).toBeVisible();
    await expect(title).toHaveCount(0);

    // Its words and its people wait for nothing else.
    letStory();
    await expect(title.getByRole("list", { name: "Who this is about" }).getByRole("listitem").first()).toBeVisible();
    const begin = title.getByRole("button", { name: "Begin", exact: true });
    await expect(begin).toBeDisabled();
    const places = () => Promise.all([title.locator(".title-page-town"), title.getByRole("list", { name: "Who this is about" }), begin].map((it) => it.boundingBox()));
    const set = await places();

    letDay();
    letMap();
    await expect(begin).toBeEnabled();
    await expect(title.getByRole("link", { name: "Montclair" })).toBeVisible();
    expect(await places()).toEqual(set);

    letGame();
    await expect(page.locator(".town-canvas-wrapper")).toHaveAttribute("aria-busy", "false", { timeout: BOOT_MS });
    expect(await places()).toEqual(set);
  });
}

test("on a slow line it still opens with its story, and says so when a day is late", async ({ page }) => {
  let arrive = () => {};
  const late = new Promise<void>((resolve) => { arrive = resolve; });
  // The page asks for its town's story long before it can be told where it is.
  await page.route(/campaign\.index\.json$/, async (route) => { await new Promise((r) => setTimeout(r, 1500)); await route.continue(); });
  await page.route(/campaign\.d(?:0[1-9]|[12]\d)\.json$/, async (route) => { await late; await route.continue(); });
  await page.goto("/#/town/dover");
  const title = page.getByRole("region", { name: "Dover: how this begins" });
  await expect(title).toBeVisible({ timeout: BOOT_MS });
  await title.getByRole("button", { name: "Begin", exact: true }).click({ timeout: BOOT_MS });
  await page.evaluate(() => {
    const { engine } = (window as unknown as Hooks).__demoPlayer;
    let here = 0;
    while (engine.eventAt(here)) here++;
    engine.seekToTime(engine.timing!.timeAt(here) - 500);
    engine.play();
  });
  const notice = page.locator(".almanac-late");
  await expect(notice).toHaveText("The next day is on its way.", { timeout: 15_000 });
  arrive();
  await expect(notice).toHaveCount(0, { timeout: 15_000 });
});

test("a conversation is heard in the town and written out on the page, and its cause can be heard again", async ({ page }) => {
  await openTown(page, "dover");
  const turn = await page.evaluate(() => {
    const { story, goToStep } = (window as unknown as Hooks).__demoPlayer;
    const steps = story!.steps;
    const i = steps.findIndex((s) => s.kind === "turn" && s.because.some((c) => c.talkId && steps.some((t) => t.kind === "talk" && t.id === c.talkId)));
    const step = steps[i];
    if (step?.kind !== "turn") throw new Error("the recording should have a change of mind with a talk behind it");
    goToStep(i);
    return { title: step.title, agentId: step.agentId, now: step.now };
  });
  const story = page.getByRole("tabpanel", { name: "Story" });
  // The reasons first. What they decided is not given away before it happens.
  await expect(story.getByRole("list", { name: "What the record gives as the reasons" })).toBeVisible();
  const landed = () => page.evaluate((id) => (window as unknown as Hooks).__town.snapshot().agents[id]?.opinion, turn.agentId);
  if ((await landed()) !== turn.now) await expect(story.locator(".now h3")).toHaveText(/^What .+ had heard$/);
  await expect(story.locator(".now h3")).not.toHaveText(/^What .+ had heard$/, { timeout: 15_000 });
  await expect.poll(landed, { timeout: 15_000 }).toBe(turn.now);

  // They walk back to where it was said, which without a graphics card takes a while.
  await story.getByRole("button", { name: "Hear it again" }).first().click();
  await expect(page.locator(".say--line")).toBeVisible({ timeout: 40_000 });
  const spoken = (await page.locator(".say--line .say-text").first().innerText()).replace(/[“”]/g, "");
  await expect(story.locator(".lines")).toContainText(spoken.slice(0, 24));
});

test("nothing that has not happened yet is on the page", async ({ page }) => {
  await openTown(page, "dover");
  await pause(page);
  const slider = page.getByRole("slider", { name: "Place in the recording" });
  await slider.press("Home");
  const story = page.getByRole("tabpanel", { name: "Story" });
  await expect(story.locator(".row:not(.cast *), .now, .past-day")).toHaveCount(0);
  await expect(page.locator(".river-faces button")).toHaveCount(0);
  // Who it is about is known from the start, until there is something to tell.
  const cast = story.getByRole("region", { name: "Who this is about" });
  await expect(cast.getByRole("button")).not.toHaveCount(0);
  await toEnd(page);
  await expect(cast).toHaveCount(0);
  await expect(story.locator(".past-day")).not.toHaveCount(0);
  await expect(page.locator(".river-faces button")).not.toHaveCount(0);
});

test("whoever a scene is about can be seen, wherever we came from", async ({ page }) => {
  await openTown(page, "montclair");
  const talks = await page.evaluate(() => (window as unknown as Hooks).__demoPlayer.story!.steps.flatMap((s) => (s.kind === "talk" ? [{ at: s.lines[0].at + 1, id: s.id, people: s.people.length }] : [])));
  expect(talks.length).toBeGreaterThan(5);
  await pause(page);
  // Into the middle of each, there and back again: people come out of doors,
  // off benches and from other conversations.
  for (const { at, id, people } of [...talks, ...[...talks].reverse()]) {
    await page.evaluate((i) => (window as unknown as Hooks).__demoPlayer.seekTo(i), at);
    await expect.poll(() => page.evaluate(() => (window as unknown as Hooks).__town.onStage()), { timeout: 20_000 }).toMatchObject({ id, settled: true });
    const stage = await page.evaluate(() => (window as unknown as Hooks).__town.onStage());
    expect(stage!.people, id).toHaveLength(people);
    for (const p of stage!.people) expect({ ...p, behind: p.behind <= 0.12 }, `${id}: ${p.id}`).toMatchObject({ drawn: true, seated: false, behind: true });
  }
});

test("when a town's story is over, the same days can be seen from another town", async ({ page }) => {
  await openTown(page, "dover");
  await toEnd(page);
  await page.keyboard.press("Escape");
  const ending = page.getByRole("region", { name: "That was Dover." });
  await expect(ending.getByRole("button")).toHaveCount(3);
  await ending.getByRole("button", { name: /See it from Montclair/ }).click();
  await expect(page).toHaveURL(/#\/town\/montclair$/);
  await expect(page.getByRole("heading", { level: 1, name: "Montclair" })).toBeVisible();
  // From the beginning, and already under way.
  await expect.poll(() => position(page)).toBeLessThan(700);
  await expect(page.getByRole("button", { name: "Pause", exact: true })).toBeVisible();
});

test("space, the arrows and the slider's keys all move through the recording", async ({ page }) => {
  await openTown(page, "dover");
  await pause(page);
  const slider = page.getByRole("slider", { name: "Place in the recording" });
  await slider.focus();
  await slider.press("Home");
  await expect.poll(() => position(page)).toBe(0);
  await slider.press("ArrowRight");
  await expect.poll(() => position(page)).toBeGreaterThan(0);
  const day = await slider.getAttribute("aria-valuetext");
  await slider.press("PageUp");
  await expect.poll(() => slider.getAttribute("aria-valuetext")).not.toBe(day);

  // From the page itself, not from a control.
  await page.locator("main").focus();
  await page.keyboard.press("Space");
  await expect(page.getByRole("button", { name: "Pause", exact: true })).toBeVisible();
  await page.keyboard.press("Space");
  await expect(page.getByRole("button", { name: "Play", exact: true })).toBeVisible();
  const here = await position(page);
  await page.keyboard.press("ArrowRight");
  await expect.poll(() => position(page)).toBeGreaterThan(here);
});

test("standing anywhere in the recording shows exactly what the record holds there", async ({ page }) => {
  await openTown(page, "dover", "?feed=one-day");
  await pause(page);
  const { events, chapter } = await page.evaluate(async () => {
    const manifest = await fetch("./demo/manifest.json").then((r) => r.json());
    const feeds: Array<{ id: string; file: string }> = manifest.feeds[manifest.default];
    const feed = await fetch(`./demo/${feeds.find((f) => f.id === "one-day")!.file}`).then((r) => r.json());
    return { events: feed.events, chapter: feed.events.findIndex((e: { type: string }, i: number) => i > 500 && e.type === "round_started") };
  }) as { events: SimulationEvent[]; chapter: number };
  expect(chapter, "a beat beyond the live window").toBeGreaterThan(LIVE_WINDOW);

  // Somebody who walks on both sides of it. No name, town or option is assumed.
  const moves = new Map<string, Array<{ i: number; town: string }>>();
  events.forEach((e, i) => { if (e.type === "agent_moved" && Number.isFinite(e.x)) moves.set(e.agent_id, [...(moves.get(e.agent_id) ?? []), { i, town: e.town }]); });
  const [agentId, path] = [...moves].find(([, m]) => m.every((x) => x.town === "dover") && m.some((x) => x.i < chapter) && m.some((x) => x.i > chapter))!;
  const roster = events.find((e) => e.type === "simulation_started")!;
  const born = roster.type === "simulation_started" ? roster.agents.find((a) => a.id === agentId)! : null!;
  expect(path.length).toBeGreaterThan(1);

  const recorded = (upTo: number) => {
    const at = { x: NaN, y: NaN, opinion: born.opinion.candidate, clock: { hour: 8, minute: 0 }, weather: "clear" };
    for (const e of events.slice(0, upTo)) {
      if (e.type === "agent_moved" && e.agent_id === agentId) { at.x = e.x!; at.y = e.y!; }
      else if (e.type === "opinion_changed" && e.agent_id === agentId) at.opinion = e.new_opinion.candidate;
      else if (e.type === "world_clock_tick") at.clock = { hour: e.hour, minute: e.minute };
      else if (e.type === "weather_changed") at.weather = e.weather;
    }
    return at;
  };
  // Residents take a free seat near the recorded point, never across town.
  const SEAT = { x: 176, y: 140 };
  const matches = async (upTo: number) => {
    const want = recorded(upTo);
    await expect.poll(() => page.evaluate((id) => {
      const s = (window as unknown as Hooks).__town?.snapshot();
      const a = s?.agents[id];
      return s && a ? { x: a.x, y: a.y, opinion: a.opinion, words: a.speechBubbles, clock: s.clock, weather: s.weather, talking: s.conversationSpotlight } : null;
    }, agentId).then((got) => got && {
      near: Math.abs(got.x - want.x) <= SEAT.x && Math.abs(got.y - want.y) <= SEAT.y,
      opinion: got.opinion, words: got.words, clock: got.clock, weather: got.weather, talking: got.talking,
    }), { timeout: 12_000 }).toEqual({ near: true, opinion: want.opinion, words: 0, clock: want.clock, weather: want.weather, talking: false });
  };

  const end = await toEnd(page);
  expect(end).toBe(events.length);
  await matches(end);
  // Back across more than the live window, then forward again: the same town.
  await page.evaluate((i) => (window as unknown as Hooks).__demoPlayer.seekTo(i), chapter + 1);
  await expect.poll(() => position(page)).toBe(chapter + 1);
  await matches(chapter + 1);
  await toEnd(page);
  await matches(end);
});

test("whoever the story follows to the polls is at the box while it is with them, and nobody else is", async ({ page }) => {
  await openTown(page, "montclair");
  await pause(page);
  // Every day of it, so that nothing is waited for.
  await toEnd(page);
  type Vote = { agentId: string; start: number; end: number; goes: boolean };
  const votes = await page.evaluate(async () => {
    const index = await fetch("./demo/nj11-2026--campaign.index.json").then((r) => r.json());
    const story = await fetch(`./demo/${index.stories.montclair}`).then((r) => r.json());
    const out: Vote[] = [];
    let t = 0;
    for (const step of story.steps) {
      if (step.kind === "vote") out.push({ agentId: step.agentId, start: t, end: t + step.ms, goes: step.eligible && !step.absent });
      t += step.ms;
    }
    return out;
  }) as Vote[];
  expect(votes.map((v) => v.goes)).toEqual([false, false, true, true, true]);

  const has = (id: string) => page.evaluate((who) => (window as unknown as Hooks).__town.snapshot().agents[who]?.decided, id);
  const played = () => page.evaluate(() => (window as unknown as Hooks).__demoPlayer.time);
  for (const v of votes.slice(1, 4)) {
    await page.evaluate((t) => { const p = (window as unknown as Hooks).__demoPlayer; p.seekToTime(t); p.setSpeed(2); p.play(); }, v.start - 6000);
    await expect.poll(played, { timeout: 30_000, intervals: [100] }).toBeGreaterThan(v.start - 5900);
    expect(await has(v.agentId), `${v.agentId} has not voted yet`).toBe(false);
    if (v.goes) {
      // Their ballot drops inside their own scene, whatever this machine is doing.
      await expect.poll(() => has(v.agentId), { timeout: 30_000, intervals: [100] }).toBe(true);
      expect(await played()).toBeLessThan(v.end + 1500);
    } else {
      await expect.poll(played, { timeout: 30_000, intervals: [100] }).toBeGreaterThan(v.end);
      expect(await has(v.agentId)).toBe(false);
    }
  }
  // Coming in on the middle of it, from anywhere on the timeline, is no different.
  const last = votes[4];
  await page.evaluate((t) => { const p = (window as unknown as Hooks).__demoPlayer; p.pause(); p.seekToTime(t); }, last.start + 900);
  expect(await has(last.agentId), `${last.agentId} is on the way`).toBe(false);
  await page.evaluate(() => (window as unknown as Hooks).__demoPlayer.play());
  await expect.poll(() => has(last.agentId), { timeout: 30_000, intervals: [100] }).toBe(true);
  expect(await played()).toBeLessThan(last.end + 1500);
});

test("the one-day recording is told in hours, never in days it does not have", async ({ page }) => {
  await openTown(page, "dover", "?feed=one-day");
  await pause(page);
  const marks = page.locator(".river-days button");
  await expect(marks.first()).toBeVisible();
  for (const label of await marks.allInnerTexts()) expect(label).toMatch(/^\d{1,2}(?::\d\d)? [AP]M$/);
  await expect(page.locator(".mast-when")).toHaveText(/^\d{1,2}:\d\d [AP]M/);
  await expect(page.locator(".mast-left")).toHaveCount(0);
  await page.getByRole("tab", { name: "Today" }).click();
  const today = page.getByRole("tabpanel", { name: "Today" });
  await expect(today.getByRole("heading", { level: 2 })).toHaveText("How the day goes");
  await expect(today).not.toContainText(/\bDay \d|\bRound \d/);
});

/* ── A recording from another scenario, with a calendar and no cut ── */

const PLAN = [
  { round: 0, phases: ["seed", "converse"], clock: "09:00", day: 1, date: "2026-04-11", weekday: "saturday", beat: "morning", label: "Market day" },
  { round: 1, phases: ["converse", "opinion"], clock: "18:00", day: 1, date: "2026-04-11", weekday: "saturday", beat: "evening", label: null },
  { round: 2, phases: ["vote"], clock: "07:00", day: 2, date: "2026-04-12", weekday: "sunday", beat: "early", label: "Election day" },
  { round: 3, phases: ["results"], clock: "21:00", day: 2, date: "2026-04-12", weekday: "sunday", beat: "night", label: "Election day" },
];

async function stageHarbor(page: Page) {
  const beat = (p: typeof PLAN[number]) => [
    { type: "round_started", round: p.round, town: "harbor", total_rounds: 4, day: p.day, date: p.date, weekday: p.weekday, beat: p.beat, label: p.label, preset: "campaign" },
    { type: "world_clock_tick", hour: Number(p.clock.slice(0, 2)), minute: 0, town: "harbor", day: p.day, date: p.date },
  ];
  const mara = {
    id: "mara-lee", name: "Mara Lee", town: "harbor", occupation: "Harbormaster", location: "Harbor Hall", current_activity: "idle", initials: "ML", color: "#397C78",
    opinion: { candidate: "undecided", confidence: 40, reasoning: "Listening first.", top_issues: ["flooding"] },
  };
  await stageScenario(page, {
    scenario: {
      id: "calendar-fixture", title: "The Calendar Fixture", question: "Does the calendar render?",
      options: [{ id: "yes", name: "Yes", label: "Yes", color: "#397C78" }, { id: "no", name: "No", label: "No", color: "#9B6741" }],
      towns: [{ id: "harbor", name: "Harbor Point", tagline: "Fixture town", color: "#397C78" }],
      total_rounds: 4, round_plan: [{ round: 0, phases: ["seed"], clock: "08:00" }], presets: ["quick", "campaign"],
      campaign: { start_date: "2026-04-11", election_date: "2026-04-12", days: 2, total_rounds: 4, beats_per_day: 2 },
      dates: { decision_day: "2026-04-12", prose: "A fixture vote." },
    },
    towns: {
      harbor: {
        name: "Harbor Point", tagline: "Fixture town", accent_color: "#397C78",
        landmarks: [
          { name: "Harbor Hall", x: 500, y: 220, width: 170, height: 120, type: "building", color: "#C7A774" },
          { name: "Marsh Green", x: 220, y: 500, width: 240, height: 150, type: "park", color: "#759B68" },
          { name: "Causeway", x: 100, y: 390, width: 1000, height: 34, type: "road", color: "#A58A69" },
        ],
      },
    },
    events: [
      { type: "simulation_started", towns: ["harbor"], agents: [mara], preset: "campaign", plan: PLAN },
      ...beat(PLAN[0]),
      { type: "agent_speech", agent_id: "mara-lee", agent_name: "Mara Lee", town: "harbor", text: "Morning, all.", location: "Harbor Hall" },
      ...beat(PLAN[1]),
      {
        type: "opinion_changed", agent_id: "mara-lee", agent_name: "Mara Lee", town: "harbor", round: 1,
        old_opinion: mara.opinion, new_opinion: { candidate: "yes", confidence: 62, reasoning: "The causeway floods every spring.", top_issues: ["flooding"] },
        trigger: { kind: "reflection" }, influences: [], reason: "The causeway floods every spring.",
      },
      ...beat(PLAN[2]),
      ...beat(PLAN[3]),
    ],
  });
}

test("a recorded campaign reads in days, and a day that is over folds into what happened in it", async ({ page }) => {
  await stageHarbor(page);
  await openTown(page, "harbor", "?scenario=calendar-fixture");
  await pause(page);
  const mast = page.locator(".mast");
  const days = page.locator(".river-days button");
  await expect(days).toHaveText(["Apr 11", "12"]);

  await page.evaluate(() => (window as unknown as Hooks).__demoPlayer.seekTo(3));
  await expect(mast).toContainText("Saturday, April 11");
  await expect(mast).toContainText("The vote is tomorrow");
  await page.getByRole("tab", { name: "Today" }).click();
  const today = page.getByRole("tabpanel", { name: "Today" });
  await expect(today.getByRole("heading", { level: 2 })).toHaveText("Day 1 of 2");
  await expect(today.locator(".programme li")).toHaveText([/9:00 AM\s*Market day/, /6:00 PM\s*Talk on the way home, then time to think/]);

  // Election day. The day before is one line now, with its change of mind in it.
  await toEnd(page);
  await expect(mast).toContainText("Sunday, April 12, 9:00 PM");
  await expect(today.getByRole("heading", { level: 2 })).toHaveText("Day 2 of 2");
  await expect(today.locator(".programme li[aria-current]")).toContainText("9:00 PM");
  await page.getByRole("tab", { name: "Story" }).click();
  const before = page.locator(".past-day").filter({ hasText: "Saturday, April 11" });
  await expect(before).toContainText("One change of mind");
  await before.locator("summary").click();
  await expect(before.getByRole("button", { name: /Mara leaned toward Yes.*Undecided.*Yes/s })).toBeVisible();
});

test("a scenario with several recordings offers them all and honours ?feed=", async ({ page }) => {
  const asked: string[] = [];
  page.on("request", (r) => { const m = /\/demo\/(nj11-2026--[a-z-]+)\.index\.json/.exec(r.url()); if (m) asked.push(m[1]); });
  await openTown(page, "dover", "?feed=one-day");
  const choices = page.getByRole("button", { name: "What to watch" });
  await choices.click();
  const recording = page.getByRole("combobox", { name: "Recording" });
  await expect(recording).toHaveValue("one-day");
  expect(asked).toEqual(expect.arrayContaining(["nj11-2026--one-day"]));
  expect(asked).not.toContain("nj11-2026--campaign");

  await recording.selectOption("campaign");
  await expect(page).toHaveURL(/[?&]feed=campaign/);
  await townIsStanding(page);
  await choices.click();
  await expect(page.getByRole("combobox", { name: "Recording" })).toHaveValue("campaign");
  // The whole record is there for whoever wants all of it.
  await page.getByRole("radio", { name: /^Everything/ }).check();
  await expect.poll(() => page.evaluate(() => (window as unknown as Hooks).__demoPlayer.mode)).toBe("record");
});
