import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

/**
 * Every place where a visitor deals with one resident, on its own: a page
 * about them, a row in the list, the card over their head, a door, the first
 * steps, moving in, and the journal. Nothing here reaches a backend.
 */

const AT = { start: 3, talk: 4, turn: 9, ballot: 13 } as const;

const scenario = {
  id: "people-fixture", title: "Harbor budget", question: "What should Harbor do about the library's roof?", decision_kind: "vote",
  options: [{ id: "yes", name: "Repair it", label: "Repair", color: "#397C78" }, { id: "no", name: "Replace it", label: "Replace", color: "#9B6741" }],
  undecided: { id: "undecided", label: "Undecided", color: "#8A7E6E" },
  towns: [{ id: "harbor", name: "Harbor", tagline: "A library by the sea", color: "#397C78" }, { id: "ridge", name: "Ridge End", tagline: "Above the fog", color: "#9B6741" }],
  total_rounds: 4, dates: { decision_day: "2027-03-02", prose: "A fictional budget." },
  responsible_use: {
    core_notice: "Township is a simulation, not a poll. Its outputs do not measure real public opinion and must never be presented as if they do.",
    residents_notice: "Fictional residents.", subjects_notice: "Fictional question.", outputs_notice: "Synthetic output.",
  },
};

test.beforeEach(async ({ page }) => {
  await page.route("**/api/**", (route) => route.fulfill({ json: new URL(route.request().url()).pathname === "/api/scenario" ? scenario : { status: "ok" } }));
});

async function show(page: Page, query: string) {
  await page.goto(`/interaction-tests/people.html?show=${query}`);
  await expect(page.getByRole("main")).toBeVisible();
}

const told = (page: Page) => page.getByLabel("Told");

async function axeClean(page: Page, surface: string) {
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => `${n.target.join(" ")} ${n.failureSummary}`).join(" | ")}`), surface).toEqual([]);
}

/* ── A page about a person ─────────────────────────────────── */

test("a page is worth reading before anybody has said a word", async ({ page }) => {
  await show(page, "person&at=1");
  const ada = page.getByRole("article", { name: "Ada Lind" });
  await expect(ada.getByText("Four buckets now.")).toBeVisible();
  await expect(ada.getByText("Whether anyone reads the minutes")).toBeVisible();
  await expect(ada.getByText("Opens up and counts the returns")).toBeVisible();
  await expect(ada.getByText("Ada has not talked with anyone yet.")).toBeVisible();
  await axeClean(page, "a person who has said nothing");
});

test("a change of mind shows its day, the sentence that did it, and the way back to it", async ({ page }) => {
  await show(page, "person");
  const ada = page.getByRole("article", { name: "Ada Lind" });
  await expect(ada.getByRole("heading", { name: "How Ada got here" })).toBeVisible();
  const turn = ada.getByRole("listitem").filter({ has: page.getByRole("heading", { name: "Ada came around to Repair" }) });
  await expect(turn).toContainText("Bo and Lee said, “");
  await expect(turn).toContainText("four buckets");
  await expect(turn).toContainText("I counted them again on my way home.");
  // It goes to the talk that did it, not to the note written that evening.
  await turn.getByRole("button", { name: /^Go to March 1, evening/ }).click();
  await expect(told(page)).toHaveText(`go to ${AT.talk}`);
  // The rest of the thought is there for whoever wants it.
  const more = turn.getByRole("button", { name: "more" });
  await more.click();
  await expect(turn).toContainText("A town that can count to four can fix a roof.");
  await turn.getByRole("button", { name: "Bo and Lee" }).click();
  // The next person's page begins at its beginning, for eyes and keyboard alike.
  const next = page.getByRole("article", { name: "Bo and Lee Marsh" });
  await expect(next).toBeFocused();
  expect(await next.evaluate((el) => el.getBoundingClientRect().top)).toBeGreaterThanOrEqual(-1);
});

test("conversations open by day, both sides, with everything that was said", async ({ page }) => {
  await show(page, "person");
  const day = page.getByRole("button", { name: /Monday, March 1/ });
  await expect(day).toHaveAttribute("aria-expanded", "false");
  await day.focus();
  await page.keyboard.press("Enter");
  const talk = page.getByRole("button", { name: /With Bo and Lee/ });
  await expect(talk).toContainText("Four buckets is not a budget question any more.");
  await talk.click();
  await expect(page.locator(".dialogue").getByText("I told the board in October and I will tell them again.")).toBeVisible();
  // What she did while she said it is not something she said.
  await expect(page.locator(".said-gesture")).toHaveText("winces");
  await page.getByRole("button", { name: "Go to the talk with Bo and Lee" }).click();
  await expect(told(page)).toHaveText(`go to ${AT.talk}`);
  await axeClean(page, "a person's page, opened up");
});

test("a run that says more shows what was overheard, what was held against, and who could not vote", async ({ page }) => {
  await show(page, "person&run=newer");
  const ada = page.getByRole("article", { name: "Ada Lind" });
  const doubt = ada.getByRole("listitem").filter({ has: page.getByRole("heading", { name: "Ada let go of Repair" }) });
  await expect(doubt).toContainText("Ada overheard Nia say, “They patched it in the spring as well.");
  const held = ada.getByRole("listitem").filter({ has: page.getByRole("heading", { name: "Ada heard Bo and Lee out, and stayed" }) });
  await expect(held).toContainText("Bo and Lee said, “The buckets are full. Fix it now.”");
  await page.getByRole("button", { name: /With Bo and Lee and Nia/ }).click();
  await expect(ada.getByText("Bo owed Nia an answer.")).toBeVisible();
  await axeClean(page, "a person in a newer run");

  await show(page, "person&run=newer&id=nia");
  const outside = page.getByRole("listitem").filter({ has: page.getByRole("heading", { name: "Nia could not vote" }) });
  await expect(outside).toContainText("Would have chosen Replace.");
  await expect(outside).toContainText("“I shelved returns all day. Nobody asked me.”");
  await axeClean(page, "somebody who could not vote");
});

test("following and leaving are the caller's to do", async ({ page }) => {
  await show(page, "person");
  await page.getByRole("button", { name: "Follow Ada" }).click();
  await expect(page.getByRole("button", { name: "Following Ada" })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Close Ada’s page" }).click();
  await expect(told(page)).toHaveText("close");
});

test("in a live town a person can be talked to, and nothing pretends to go back in time", async ({ page }) => {
  await show(page, "person&live=1");
  await page.getByRole("button", { name: "Talk to Ada" }).click();
  await expect(told(page)).toHaveText("talk");
  await expect(page.getByRole("button", { name: /^Go to/ })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /^Follow/ })).toHaveCount(0);
});

test("a couple, a generated neighbor and somebody who cannot vote are each said plainly", async ({ page }) => {
  await show(page, "person&id=bo");
  await expect(page.getByRole("article", { name: "Bo and Lee Marsh" })).toBeVisible();
  await axeClean(page, "a couple");
  await show(page, "person&id=nia");
  await expect(page.getByText("The program made Nia up to fill out the town.")).toBeVisible();
  await axeClean(page, "a generated neighbor");
  await show(page, "person&vote=0");
  await expect(page.getByText("Ada lives here but cannot vote.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Ada could not vote" })).toBeVisible();
  await expect(page.getByText("Ada voted")).toHaveCount(0);
});

/* ── The list ──────────────────────────────────────────────── */

test("a row says who, what they do, where they stand and what moved them, and calls the latest handler", async ({ page }) => {
  await show(page, "residents");
  const ada = page.getByRole("button", { name: /^Ada Lind/ });
  for (const words of ["Librarian", "Repair", "Moved after talking with Bo"]) await expect(ada).toContainText(words);
  await expect(page.getByRole("button", { name: /^Bo and Lee Marsh/ }).getByRole("img", { name: "You have talked" })).toBeVisible();
  await page.getByRole("button", { name: "Another event" }).click();
  await ada.click();
  await expect(told(page)).toHaveText("open ada after 1");
  await axeClean(page, "the residents list");
});

/* ── In the street ─────────────────────────────────────────── */

test("the card over somebody is one button that says what it does", async ({ page }) => {
  await show(page, "near");
  await axeClean(page, "somebody in reach");
  await page.getByRole("button", { name: /^Talk to Bo and Lee Marsh/ }).click();
  await expect(told(page)).toHaveText("talk");
  await show(page, "near&stale=1");
  await expect(page.locator(".proximity-card")).toBeDisabled();
});

test("a door shows who is inside and what was said, and leaves the walking keys alone", async ({ page }) => {
  await show(page, "place");
  const card = page.getByRole("dialog", { name: "Library" });
  await expect(card).toBeFocused();
  await expect(card.getByText("Three people are here.")).toBeVisible();
  await expect(card.getByRole("list", { name: "Said here" })).toContainText("four buckets");
  await axeClean(page, "a door");
  await card.getByRole("button", { name: "Talk to Ada" }).click();
  await expect(told(page)).toHaveText("talk ada");
  await show(page, "place&empty=1");
  await expect(page.getByText("Nobody is here right now")).toBeVisible();
  await expect(page.getByText("It is quiet here just now.")).toBeVisible();
});

test("walking is learned by walking, once", async ({ page }) => {
  await show(page, "lesson");
  const lesson = page.locator(".lesson");
  const street = (call: string) => page.evaluate((c) => new Function("s", c)((window as unknown as { __street: unknown }).__street), call);
  await street("s.tell('postupdate')");
  await expect(lesson).toHaveRole("status");
  await expect(lesson).toContainText("Walk with these");
  await axeClean(page, "the first lesson");
  await page.keyboard.down("d");
  await expect(page.locator(".key[data-key=D]")).toHaveAttribute("data-down", "true");
  await page.keyboard.up("d");
  await street("s.walk(40)");
  await expect(lesson).toContainText("Walk with these");
  await street("s.walk(80)");
  await expect(lesson).toHaveText("Find a neighbor");
  await street("s.tell('proximity-agent', 'ada')");
  await expect(lesson).toHaveCount(0);
  await page.reload();
  await street("s.tell('postupdate')");
  await expect(lesson).toHaveCount(0);
});

/* ── Moving in ─────────────────────────────────────────────── */

test("moving in keeps exactly what was written, and shows you as you will look", async ({ page }) => {
  await show(page, "arriving");
  await page.getByLabel("Your name").fill("  Alex Rivera ");
  await page.getByRole("radio", { name: "Portrait 4" }).focus();
  await page.keyboard.press("Space");
  await page.getByLabel("Outfit").selectOption("labor");
  await page.getByRole("radio", { name: /Ridge End/ }).focus();
  await page.keyboard.press("Space");
  await page.getByRole("radio", { name: "Repair it" }).focus();
  await page.keyboard.press("Space");
  await page.getByLabel("What do you care about?").fill("the river, , school buses,rent, a, b, c, d");
  await page.getByLabel("In your own words").fill(" I commute. ");
  await axeClean(page, "moving in");
  await page.getByRole("button", { name: "Move to Ridge End" }).click();
  await expect(page.getByLabel("Where")).toHaveText("/town/ridge");
  const kept = await page.evaluate(() => JSON.parse(localStorage.getItem("township-user-profile")!));
  expect(kept).toMatchObject({
    name: "Alex Rivera", town: "ridge", politicalLeaning: "yes", topConcerns: ["the river", "school buses", "rent", "a", "b", "c"], personality: "I commute.",
    initials: "AR", color: "#9B6741", agentId: "player-alex-rivera", spriteKey: "char-player-4", outfitKey: "labor", metAgents: [],
  });
  expect(kept.playerId).toMatch(/^player-/);
  expect(kept).not.toHaveProperty("persuadedAgents");
});

test("only a name is needed, and a browser that will not keep it says so", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(crypto, "getRandomValues", { configurable: true, value: () => { throw new Error("unavailable"); } });
  });
  await show(page, "arriving");
  await page.getByRole("button", { name: "Move to Harbor" }).click();
  await expect(page.getByLabel("Your name")).toBeFocused();
  await page.getByLabel("Your name").fill("Alex");
  await page.getByRole("button", { name: "Move to Harbor" }).click();
  await expect(page.getByRole("alert")).toContainText("This browser would not keep your details");
  await expect(page.getByRole("button", { name: "Move to Harbor" })).toBeEnabled();
  // Axe wants some randomness of its own.
  await page.evaluate(() => { Reflect.deleteProperty(crypto, "getRandomValues"); });
  await axeClean(page, "a refusal");
});

/* ── The journal ───────────────────────────────────────────── */

const entries = [
  { agent_id: "bo", agent_name: "Bo & Lee Marsh", town: "ridge", created_at: "2026-01-05T10:00:00Z", trust_before: 4, trust_after: -6, transcript: [{ role: "user", content: "It is only a roof." }, { role: "agent", content: "It is only a roof until it is your kid under it." }] },
  { agent_id: "ada", agent_name: "Ada Lind", town: "harbor", created_at: "2026-01-06T18:30:00Z", trust_before: 0, trust_after: 2, transcript: [
    { role: "user", content: "How many buckets now?" }, { role: "agent", content: "Four. *(laughs)* One is mine from home, and I would like it back before spring." }, { role: "user", content: "And then?" }, { role: "agent", content: "Then we count to five." },
  ] },
];

test("the journal is prose about who you met, latest first, with the whole talk one press away", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("township-user-profile", JSON.stringify({ name: "Visitor", town: "harbor", playerId: "fixture-player" })));
  let refused = 0;
  await page.route("**/api/journal/**", (route) => (refused++ === 0 ? route.fulfill({ status: 500, json: {} }) : route.fulfill({ json: { entries } })));
  await show(page, "journal");
  const opener = page.getByRole("button", { name: "Open journal" });
  await opener.click();
  const journal = page.getByRole("dialog", { name: "Journal" });
  await expect(journal.getByRole("button", { name: "Close the journal" })).toBeFocused();
  await expect(journal.getByRole("alert")).toContainText("Your journal would not open");
  await axeClean(page, "a journal that will not open");
  await journal.getByRole("button", { name: "Try again" }).click();

  const pages = journal.getByRole("article");
  await expect(pages).toHaveCount(2);
  await expect(pages.first()).toContainText("You asked, “How many buckets now?” Ada told you, “Four. One is mine from home, and I would like it back before spring.”");
  await expect(pages.last()).toContainText("Bo and Lee have grown guarded with you.");
  // A short talk is all there already; a longer one opens.
  await expect(pages.last().getByRole("button")).toHaveCount(0);
  await pages.first().getByRole("button", { name: "Read the whole conversation" }).click();
  await expect(pages.first()).toContainText("Then we count to five.");
  await axeClean(page, "the journal");

  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  await expect(journal).toContainText("Journal");
  expect(await journal.evaluate((el) => el.contains(document.activeElement))).toBe(true);
  await page.keyboard.press("Escape");
  await expect(journal).toHaveCount(0);
  await expect(opener).toBeFocused();
});
