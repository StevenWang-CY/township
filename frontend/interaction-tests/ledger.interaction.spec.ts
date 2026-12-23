import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { harbor, PACK, ROSTER } from "../src/lib/story/fixture";
import type { SimulationEvent } from "../src/types/messages";

/**
 * The ledger of a town running for real, and the strip it is run from: the
 * whole app, with a server that only remembers what each test gives it.
 */

const RUN = "20270505-090000-riverside-a1b2c3d4";

const scenario = {
  id: "riverside", title: "The Riverside Vote", question: "What should Harbor do with its shore — mend the pier, or plant a park?", decision_kind: "vote",
  options: PACK.options.map((o, i) => ({ ...o, color: ["#397C78", "#9B6741"][i] })), undecided: { id: "undecided", label: "Undecided", color: "#8A7E6E" },
  towns: PACK.towns.map((t) => ({ ...t, tagline: "By the water", color: "#397C78" })), total_rounds: 9, dates: { decision_day: "2026-05-04", prose: "A made-up vote." },
  campaign: { start_date: "2026-05-01", election_date: "2026-05-04", days: 5, total_rounds: 9, beats_per_day: 3 }, presets: ["quick", "campaign"],
  responsible_use: { core_notice: "Township is a simulation, not a poll. Its outputs do not measure real public opinion and must never be presented as if they do.", residents_notice: "Fictional residents.", subjects_notice: "Fictional question.", outputs_notice: "Synthetic output." },
};

/** The record as a server keeps it: the run says at the start what it plans. */
function record(): SimulationEvent[] {
  const { events } = harbor();
  const rounds = events.filter((e) => e.type === "round_started");
  const plan = rounds.map((e) => ({ round: e.round, day: e.day, date: e.date, beat: e.beat, phases: e.day === 4 ? ["converse", "vote"] : ["converse"] }));
  return events.map((e) => (e.type === "simulation_started" ? { ...e, preset: "campaign", plan, run_id: RUN } : e)) as SimulationEvent[];
}

/** Everybody who lives there, as the server lists them before a run. */
const residents = (town: string) => ROSTER.filter((a) => a.town === town).map((a) => ({
  agent_id: a.id, name: a.name, occupation: a.occupation, initial_lean: a.opinion.candidate, tier: a.tier ?? "voice", home_town: town,
}));

interface Server { status?: object; run?: object | null; at?: string }

/** What the page asked the server to do, in order. */
async function serve(page: Page, { status = {}, run = null, at = "/dashboard" }: Server) {
  const asked: Array<{ to: string; body: unknown }> = [];
  let tell = (event: object) => void event;
  await page.routeWebSocket("**/ws", (ws) => { tell = (event) => ws.send(JSON.stringify(event)); });
  await page.route("**/api/**", async (route) => {
    const { pathname } = new URL(route.request().url());
    if (route.request().method() === "POST") {
      const body = route.request().postDataJSON();
      asked.push({ to: pathname, body });
      if (pathname === "/api/gods-view") {
        tell({ type: "god_view_injection", variable: "god_view", description: body.description });
        const told = (a: typeof ROSTER[number], reasoning: string) => ({ agent_id: a.id, agent_name: a.name, town: a.town, headline: body.description, emotional_response: "anxious", impact_on_vote: "no_effect", reasoning });
        tell({ type: "gods_view_result", prompt: body.description, reactions: ROSTER.map((a) => told(a, `${a.name} had to sit down.`)) });
      }
      return route.fulfill({ json: { status: "ok" } });
    }
    const answers: Record<string, unknown> = {
      "/api/scenario": scenario,
      "/api/simulation/status": { status: "idle", is_running: false, run_id: null, usage: { provider: "mock" }, ...status },
      "/api/simulation/agents": { agents: { harbor: residents("harbor"), hill: residents("hill") } },
      "/api/runs": { runs: run ? [{ run_id: RUN, scenario_id: "riverside" }] : [] },
      [`/api/runs/${RUN}`]: run ?? {},
      [`/api/runs/${RUN}/export`]: { events: record() },
    };
    return pathname in answers ? route.fulfill({ json: answers[pathname] }) : route.fulfill({ status: 404, json: {} });
  });
  await page.goto(at);
  return asked;
}

const RECAP = "# In this run, Harbor and Hill chose The Park by one vote\n\n> **Responsible-use notice:** not a poll.\n\nFive residents spent five days on one question.\n\nThe count, town by town. Harbor: The Park 1.";

async function axeClean(page: Page) {
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`)).toEqual([]);
}

test("a finished campaign has its whole ledger, whenever one comes", async ({ page }) => {
  const asked = await serve(page, { run: { recap_markdown: RECAP, preset: "campaign", days: 5, stopped_reason: null } });
  const main = page.getByRole("main");
  await expect(main.locator(".ledger-dateline")).toContainText("The last campaign, May 1 to May 5");
  // The question, without the answers it lists: those stand in the sentence under it.
  await expect(main.getByRole("heading", { level: 1 })).toHaveText("What should Harbor do with its shore?");
  await expect(main.locator(".ledger-standing")).toHaveText("On day five, three of the five residents favor The Pier and two favor The Park.");
  await expect(main).not.toContainText("Nobody has said where they stand yet");
  for (const part of ["How minds changed", "Town by town", "What they talked about", "Who voted"]) await expect(main.getByRole("heading", { name: part })).toBeVisible();
  // Its own story, without the notice and the figures the page has already.
  const story = main.getByRole("region", { name: "In this run, Harbor and Hill chose The Park by one vote" });
  await expect(story).toContainText("Five residents spent five days on one question.");
  await expect(story).not.toContainText("Responsible-use notice");
  await expect(story).not.toContainText("The count, town by town");
  await axeClean(page);

  await expect(main.getByRole("link", { name: "Download the record" })).toHaveAttribute("href", `/api/runs/${RUN}/export`);
  await main.getByRole("button", { name: "Watch it again" }).click();
  await expect(page).toHaveURL(/\/town\/harbor$/);
  expect(asked).toEqual([{ to: "/api/simulation/replay", body: { run_id: RUN } }]);
});

test("the last run is still there to ask about", async ({ page }) => {
  await serve(page, { run: { recap_markdown: null, preset: "campaign", days: 5, stopped_reason: null }, at: "/gods-view" });
  const main = page.getByRole("main");
  await expect(main.getByRole("heading", { level: 2, name: "Fog Closes the Channel for a Third Day" })).toBeVisible();
  await expect(main).toContainText("I heard the horn at four in the morning");
  // It is asked from here too, once nothing else is going on.
  await expect(main.getByLabel("Something happens")).toBeEnabled();
  await expect(page.getByRole("button", { name: "Plan a campaign" })).toBeVisible();
  await axeClean(page);
});

test("a town that has never had a run can be asked, and we see who answers", async ({ page }) => {
  await serve(page, { at: "/gods-view" });
  const main = page.getByRole("main");
  await expect(main).toContainText("Nothing has reached town yet.");
  await main.getByLabel("Something happens").fill("The ferry stops running.");
  await main.getByRole("button", { name: "Ask the residents" }).click();
  await expect(main.getByRole("heading", { level: 2, name: "The ferry stops running" })).toBeVisible();
  const ana = main.getByRole("radio", { name: /^Ana Ruiz, anxious/ });
  await expect(ana).toBeVisible();
  // A figure on the ring, and not only the ring.
  await expect(ana.locator(".lg-standee i")).toHaveCSS("background-position", /px/);
  expect(await ana.locator(".lg-standee i").evaluate((el) => (el as HTMLElement).style.backgroundSize)).toMatch(/px/);
});

test("where nothing has happened yet there is the question, and who will be asked", async ({ page }) => {
  await serve(page, {});
  const main = page.getByRole("main");
  await expect(main.getByRole("heading", { level: 1 })).toHaveText("What should Harbor do with its shore?");
  await expect(main).toContainText("Nobody has said where they stand yet.");
  await expect(main.getByRole("region", { name: "Five people to ask" })).toContainText(/4\s*in Harbor/);
  await axeClean(page);
});

test("a campaign is planned in a sentence, from any page", async ({ page }) => {
  const asked = await serve(page, {});
  const opener = page.getByRole("button", { name: "Plan a campaign" });
  await opener.click();
  const plan = page.getByRole("dialog", { name: "Plan a campaign" });
  await expect(plan.getByLabel("Days")).toBeFocused();
  await expect(plan).toContainText("People vote on Monday, May 4.");
  await axeClean(page);
  await page.keyboard.press("Escape");
  await expect(plan).toBeHidden();
  await expect(opener).toBeFocused();

  await opener.click();
  await plan.getByLabel("Days").fill("2");
  await expect(plan).toContainText("stops on Saturday, May 2, before anybody votes.");
  await expect(plan.getByLabel("Until")).toBeHidden();
  // What costs nothing has no price to cap.
  await expect(plan.getByLabel(/Spend at most/)).toBeHidden();
  await plan.getByRole("button", { name: "Start the campaign" }).click();
  await expect(plan).toBeHidden();
  expect(asked).toEqual([{ to: "/api/simulation/start", body: { preset: "campaign", days: 2 } }]);
});

test("a campaign that stopped can go on, and one that is on can be stopped", async ({ page }) => {
  const asked = await serve(page, { run: { recap_markdown: null, preset: "campaign", days: 2, stopped_reason: "stopped" } });
  await expect(page.locator(".ledger-dateline")).toContainText("stopped early");
  await page.getByRole("button", { name: "Go on with day 3" }).click();
  expect(asked).toEqual([{ to: "/api/simulation/start", body: { preset: "campaign", resume: RUN } }]);

  const during = await page.context().newPage();
  const told = await serve(during, { status: { status: "running", is_running: true, preset: "campaign", day: 3, total_days: 6, paused: false } });
  await during.getByRole("button", { name: "Stop here" }).click();
  await expect(during.getByRole("button", { name: "Stopping…" })).toBeDisabled();
  expect(told).toEqual([{ to: "/api/simulation/stop", body: null }]);
});
