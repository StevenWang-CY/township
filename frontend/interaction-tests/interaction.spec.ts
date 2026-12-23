import AxeBuilder from "@axe-core/playwright";
import { test, expect, type Page } from "@playwright/test";

declare global {
  interface Window {
    __voice: { plays: number; pauses: number };
    __media: { stops: number; starts: number; asked: number; pending: boolean; grant: () => void };
    __lockHeld: boolean;
    __releaseLock: () => void;
  }
}

const scenario = {
  id: "interaction-fixture", title: "Harbor budget", question: "Repair the library?", decision_kind: "vote",
  options: [{ id: "yes", name: "Repair", label: "Repair", color: "#397C78" }],
  undecided: { id: "undecided", label: "Undecided", color: "#8A7E6E" },
  towns: [{ id: "harbor", name: "Harbor", tagline: "A library by the sea", color: "#397C78" }],
  total_rounds: 4, dates: { decision_day: "2026-04-12", prose: "A fictional budget." },
  responsible_use: {
    core_notice: "Township is a simulation, not a poll. Its outputs do not measure real public opinion and must never be presented as if they do.",
    residents_notice: "Fictional residents.", subjects_notice: "Fictional question.", outputs_notice: "Synthetic output.",
  },
};

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("township-user-profile", JSON.stringify({
      name: "Visitor", town: "harbor", playerId: "fixture-player",
    }));
  });
  // No test request can escape to a provider or require a backend.
  await page.route("**/api/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    return route.fulfill({ json: path === "/api/scenario" ? scenario : { memories: [], relationships: {} } });
  });
});

/** What the two of them have said, and nothing else on the page. */
const said = (page: Page) => page.getByRole("log");

async function axeClean(page: Page, surface: string) {
  const { violations } = await new AxeBuilder({ page }).include(".chat-panel").withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => `${n.target.join(" ")} ${n.failureSummary}`).join(" | ")}`), surface).toEqual([]);
}

async function openFixture(page: Page) {
  await page.goto("/interaction-tests/fixture.html");
  await expect(page.getByRole("button", { name: "Open Ada", exact: true })).toBeVisible();
}

test("the sheet responds to native activation and cancels drag without snapping", async ({ page }) => {
  await openFixture(page);
  const handle = page.getByRole("button", { name: /^(?:Open the page(?: all the way)?|Fold the page down)$/ });
  await handle.focus();
  await page.keyboard.press("Enter");
  await expect(handle).toHaveAttribute("aria-expanded", "true");
  await expect(page.locator(".bottom-sheet--snap-1")).toBeVisible();
  await page.keyboard.press("Space");
  await expect(page.locator(".bottom-sheet--snap-2")).toBeVisible();
  const box = await handle.boundingBox();
  await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2);
  await page.mouse.down();
  await page.mouse.move(box!.x + box!.width / 2, box!.y + 200);
  await handle.dispatchEvent("pointercancel", { pointerId: 1 });
  await page.mouse.up();
  await expect(page.locator(".bottom-sheet--snap-2")).toBeVisible();
  await handle.focus();
  await page.keyboard.press("Space");
  await expect(page.locator(".bottom-sheet--snap-0")).toBeVisible();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("tab", { name: "Residents", exact: true })).toBeFocused();
  await expect(page.locator(".bottom-sheet--snap-1")).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Search fixture residents" })).toBeVisible();
});

test("failed day skipping remains retryable and exposes its error", async ({ page }) => {
  await openFixture(page);
  const skip = page.getByRole("button", { name: "Next day", exact: true });
  await skip.click();
  await expect(skip).toBeEnabled();
  await expect(page.getByRole("alert")).toHaveText("Connection lost. Try again.");
  await skip.click();
  await expect(page.getByLabel("Skip attempts")).toHaveText("2");
});

test("results yields Escape to the top layer and restores its opener", async ({ page }) => {
  await openFixture(page);
  const opener = page.getByRole("button", { name: "Show results", exact: true });
  await opener.click();
  await expect(page.locator(".results-close")).toBeFocused();
  await page.getByRole("button", { name: "Show upper layer", exact: true }).evaluate((button: HTMLButtonElement) => button.click());
  await expect(page.getByRole("dialog", { name: "Upper layer" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog", { name: "Upper layer" })).toHaveCount(0);
  await expect(page.locator(".results-overlay")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator(".results-overlay")).toHaveCount(0);
  await expect(opener).toBeFocused();
});

test("closing a manual request cancels it without stale replies or cached typing", async ({ page }) => {
  let calls = 0;
  await page.route("**/api/chat/resident-a", async (route) => {
    calls++;
    await new Promise((resolve) => setTimeout(resolve, 300));
    await route.fulfill({ json: { response: "Late reply from Ada" } }).catch(() => {});
  });
  await openFixture(page);
  await page.getByRole("button", { name: "Open Ada", exact: true }).click();
  await page.getByRole("textbox", { name: "Say something to Ada" }).fill("Hello Ada");
  await page.getByRole("button", { name: "Say it" }).click();
  await expect.poll(() => calls).toBe(1);
  await page.getByRole("dialog").getByRole("button", { name: "Walk away" }).click();
  await page.waitForTimeout(400);
  await page.getByRole("button", { name: "Open Ada", exact: true }).click();
  await expect(said(page).getByText("Hello Ada")).toBeVisible();
  await expect(page.getByText("Late reply from Ada")).toHaveCount(0);
  await expect(page.getByText(/Ada is (?:still )?thinking/)).toHaveCount(0);
  await expect(page.getByRole("textbox", { name: "Say something to Ada" })).toBeEnabled();
});

test("changing residents separates transcripts and ignores IME Enter", async ({ page }) => {
  let calls = 0;
  await page.route("**/api/chat/resident-a", (route) => { calls++; return route.fulfill({ json: { response: "Ada's completed reply" } }); });
  await openFixture(page);
  await page.getByRole("button", { name: "Open Ada", exact: true }).click();
  const input = page.getByRole("textbox", { name: "Say something to Ada" });
  await input.fill("你好");
  await input.dispatchEvent("keydown", { key: "Enter", isComposing: true });
  await page.waitForTimeout(100);
  expect(calls).toBe(0);
  await input.press("Enter");
  await expect(said(page).getByText("Ada’s completed reply")).toBeVisible();
  await page.getByRole("button", { name: "Open Bea", exact: true }).evaluate((button: HTMLButtonElement) => button.click());
  await expect(page.getByRole("dialog", { name: "Bea", exact: true })).toBeVisible();
  await expect(page.getByText("Ada’s completed reply")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Open Ada", exact: true }).click();
  await expect(said(page).getByText("Ada’s completed reply")).toBeVisible();
});

test("walking away stops a character who is talking for you", async ({ page }) => {
  let calls = 0;
  await page.route("**/api/chat/auto/resident-a", async (route) => {
    calls++;
    await new Promise((resolve) => setTimeout(resolve, 250));
    await route.fulfill({ json: { user_message: "A question", agent_response: "A reply", should_end: false } }).catch(() => {});
  });
  await openFixture(page);
  await page.getByRole("button", { name: "Open Ada", exact: true }).click();
  await page.getByRole("button", { name: "Let my character talk" }).click();
  await expect.poll(() => calls).toBe(1);
  await page.keyboard.press("Escape");
  await page.waitForTimeout(1400);
  expect(calls).toBe(1);
});

test("a character who talks for you survives StrictMode without taking a turn twice", async ({ page }) => {
  let calls = 0;
  await page.route("**/api/chat/auto/resident-a", (route) => {
    calls++;
    return route.fulfill({ json: { user_message: "A question", agent_response: "The active answer", should_end: true } });
  });
  await openFixture(page);
  await page.getByRole("button", { name: "Use auto mode", exact: true }).click();
  await page.getByRole("button", { name: "Open Ada", exact: true }).click();
  await expect(said(page).getByText("The active answer")).toBeVisible();
  expect(calls).toBe(1);
});

test("taking over at once silences the answer that was on its way", async ({ page }) => {
  let calls = 0;
  await page.route("**/api/chat/auto/resident-a", (route) => {
    calls++;
    return route.fulfill({ json: { user_message: `Question ${calls}`, agent_response: `Answer ${calls}`, should_end: true } });
  });
  await openFixture(page);
  await page.getByRole("button", { name: "Open Ada", exact: true }).click();
  await page.getByRole("button", { name: "Let my character talk" }).click();
  await expect(said(page).getByText("Question 1")).toBeVisible();
  await page.getByRole("button", { name: "Take over", exact: true }).click();
  await page.getByRole("button", { name: "Let my character talk" }).click();
  await expect(said(page).getByText("Answer 2")).toBeVisible();
  await expect(page.getByText("Answer 1")).toHaveCount(0);
  await expect(page.getByText("The talk ran its course.", { exact: true })).toHaveCount(1);
  expect(calls).toBe(2);
});

test("on a phone the conversation's controls lie above the town it covers", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route("**/api/chat/resident-a", (route) => route.fulfill({ json: { response: "A phone reply" } }));
  await openFixture(page);
  await page.getByRole("button", { name: "Open Ada", exact: true }).click();
  await page.getByRole("textbox", { name: "Say something to Ada" }).fill("Hello from my phone");
  await page.getByRole("button", { name: "Say it" }).click();
  await expect(said(page).getByText("A phone reply")).toBeVisible();
  await page.getByRole("dialog").getByRole("button", { name: "Walk away" }).click();
  await expect(page.getByRole("dialog", { name: "Ada", exact: true })).toHaveCount(0);
});

test("a question that is never answered can be asked again, or another one instead", async ({ page }) => {
  await page.clock.install();
  let calls = 0;
  await page.route("**/api/chat/resident-a", async (route) => {
    calls++;
    const call = calls;
    if (call === 1) await new Promise((resolve) => setTimeout(resolve, 500));
    await route.fulfill({ json: { response: `Reply ${call}` } }).catch(() => {});
  });
  await openFixture(page);
  await page.getByRole("button", { name: "Open Ada", exact: true }).click();
  const input = page.getByRole("textbox", { name: "Say something to Ada" });
  await input.fill("Hello");
  await input.press("Enter");
  await expect.poll(() => calls).toBe(1);
  await page.clock.fastForward(60_001);
  await expect(page.getByRole("alert")).toContainText("Ada did not answer within a minute.");
  await expect(input).toBeEnabled();
  await page.getByRole("button", { name: "Ask again", exact: true }).click();
  await expect(said(page).getByText("Reply 2")).toBeVisible();
  await expect(said(page).getByText("Hello")).toHaveCount(1);
  await expect(page.getByRole("alert")).toHaveCount(0);
  await input.fill("Something else");
  await input.press("Enter");
  await expect(said(page).getByText("Reply 3")).toBeVisible();
  expect(calls).toBe(3);
});

test("closing the chat releases message voice playback", async ({ page }) => {
  await page.addInitScript(() => {
    const state = { plays: 0, pauses: 0 };
    window.__voice = state;
    Object.defineProperty(window, "Audio", { value: class {
      onended = null;
      onerror = null;
      play() { state.plays++; return Promise.resolve(); }
      pause() { state.pauses++; }
      removeAttribute() {}
    } });
  });
  await page.route("**/api/chat/resident-a", (route) => route.fulfill({ json: { response: "A voice to listen to" } }));
  await page.route("**/api/tts", (route) => route.fulfill({ contentType: "audio/mpeg", body: "fixture-audio" }));
  await openFixture(page);
  await page.getByRole("button", { name: "Open Ada", exact: true }).click();
  await page.getByRole("textbox", { name: "Say something to Ada" }).fill("Hello");
  await page.getByRole("button", { name: "Say it" }).click();
  await page.getByRole("button", { name: "Hear this aloud" }).click();
  await expect.poll(() => page.evaluate(() => window.__voice.plays)).toBe(1);
  await page.keyboard.press("Escape");
  await expect.poll(() => page.evaluate(() => window.__voice.pauses)).toBeGreaterThan(0);
});

test("manual timeout also cancels a queued private-capability lock", async ({ page }) => {
  await page.clock.install();
  await openFixture(page);
  await page.getByRole("button", { name: "Open Ada", exact: true }).click();
  await page.evaluate(() => {
    void navigator.locks.request("township-player-capability-v1", async () => {
      window.__lockHeld = true;
      await new Promise<void>((resolve) => { window.__releaseLock = resolve; });
    });
  });
  await expect.poll(() => page.evaluate(() => window.__lockHeld)).toBe(true);
  const input = page.getByRole("textbox", { name: "Say something to Ada" });
  await input.fill("Hello while registration is busy");
  await input.press("Enter");
  await expect(input).toBeDisabled();
  await page.clock.fastForward(60_001);
  await expect(page.getByRole("alert")).toContainText("Ada did not answer within a minute.");
  await expect(input).toBeEnabled();
  await page.evaluate(() => window.__releaseLock());
});

test("closing a recording stops microphone tracks, including pending permission", async ({ page }) => {
  await page.addInitScript(() => {
    const state = { stops: 0, starts: 0, asked: 0, pending: false, grant: () => {} };
    window.__media = state;
    const stream = { getTracks: () => [{ stop: () => { state.stops++; } }] };
    Object.defineProperty(navigator, "mediaDevices", { value: {
      getUserMedia: () => { state.asked++; return state.pending ? new Promise((resolve) => { state.grant = () => resolve(stream); }) : Promise.resolve(stream); },
    } });
    Object.defineProperty(window, "MediaRecorder", { value: class {
      state = "inactive";
      mimeType = "audio/webm";
      onstop: null | (() => void) = null;
      ondataavailable = null;
      start() { this.state = "recording"; state.starts++; }
      stop() { this.state = "inactive"; this.onstop?.(); }
    } });
  });
  await openFixture(page);
  // The box takes the keyboard a moment after a conversation opens. Whoever goes
  // to the microphone goes there after that.
  const toMic = async () => {
    await page.getByRole("button", { name: "Open Ada", exact: true }).click();
    await expect(page.getByRole("textbox", { name: "Say something to Ada" })).toBeFocused();
    await page.getByRole("button", { name: "Hold to speak" }).focus();
  };
  await toMic();
  await page.keyboard.down("Space");
  await expect.poll(() => page.evaluate(() => window.__media.starts)).toBe(1);
  await page.keyboard.press("Escape");
  await page.keyboard.up("Space");
  await expect.poll(() => page.evaluate(() => window.__media.stops)).toBe(1);
  await page.evaluate(() => { window.__media.pending = true; });
  await toMic();
  await page.keyboard.down("Space");
  await page.keyboard.up("Space");
  // The browser is asked a moment after the key: there is nothing to grant before.
  await page.waitForFunction(() => window.__media.asked === 2);
  await page.evaluate(() => { window.__media.grant(); });
  await expect.poll(() => page.evaluate(() => window.__media.stops)).toBe(2);
  expect(await page.evaluate(() => window.__media.starts)).toBe(1);
});

test("a conversation offers questions about this one person, and each is asked once", async ({ page }) => {
  await page.route("**/api/chat/resident-a", (route) => route.fulfill({ json: { response: "Four buckets, that is what.", trust: 6 } }));
  await openFixture(page);
  await page.getByRole("button", { name: "Open Ada", exact: true }).click();
  await expect(said(page)).toContainText("You walked up to Ada. You had not met before.");
  const could = page.getByRole("group", { name: "You could ask Ada" });
  await expect(could.getByRole("button")).toHaveText(["What worries you most about the cost of the roof?", "How did you and Bea become friends?", "What would help you decide?"]);
  await axeClean(page, "before anybody speaks");

  await could.getByRole("button").first().click();
  await expect(said(page).getByText("Four buckets, that is what.")).toBeVisible();
  await expect(could.getByRole("button")).toHaveCount(3);
  await expect(could.getByText("the cost of the roof")).toHaveCount(0);
  // The hand that asked can go on typing.
  await expect(page.getByRole("textbox", { name: "Say something to Ada" })).toBeFocused();
  await axeClean(page, "after an answer");
});

test("on a low screen a talk is read from its beginning, and an answer from its question", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 520 });
  await page.route("**/api/chat/resident-a", (route) => route.fulfill({ json: { response: "It is a long story. ".repeat(40), trust: 6 } }));
  await openFixture(page);
  await page.getByRole("button", { name: "Open Ada", exact: true }).click();
  await expect(said(page).getByText("You walked up to Ada.")).toBeInViewport({ ratio: 1 });
  await page.getByRole("button", { name: "What would help you decide?" }).click();
  await expect(said(page)).toContainText("It is a long story.");
  await expect(said(page).getByText("What would help you decide?")).toBeInViewport({ ratio: 1 });
});

test("the key that says hello is not the first thing said", async ({ page }) => {
  await openFixture(page);
  // Held down, as a hand that has just walked up to somebody does.
  for (let i = 0; i < 4; i++) await page.keyboard.down("e");
  const input = page.getByRole("textbox", { name: "Say something to Ada" });
  await expect(input).toBeFocused();
  for (let i = 0; i < 3; i++) await page.keyboard.down("e");
  await page.keyboard.up("e");
  await expect(input).toHaveValue("");
  await page.keyboard.type("Evening, Ada");
  await expect(input).toHaveValue("Evening, Ada");
});

test("waiting and failing are said plainly, and the keyboard never leaves the conversation", async ({ page }) => {
  await page.clock.install();
  let calls = 0;
  await page.route("**/api/chat/resident-a", (route) => {
    calls++;
    return calls === 1 ? undefined : route.fulfill({ status: calls === 2 ? 503 : 404, json: { error: "unavailable" } });
  });
  await openFixture(page);
  await page.getByRole("button", { name: "Open Ada", exact: true }).click();
  const input = page.getByRole("textbox", { name: "Say something to Ada" });
  await input.fill("Hello");
  await input.press("Enter");
  await expect(page.getByText("Ada is thinking…")).toBeVisible();
  await axeClean(page, "waiting");
  for (let i = 0; i < 6; i++) {
    await page.keyboard.press("Tab");
    expect(await page.evaluate(() => document.querySelector(".chat-panel")!.contains(document.activeElement))).toBe(true);
  }
  await page.clock.fastForward(12_000);
  await expect(page.getByText("Ada is still thinking. It can take up to a minute.")).toBeVisible();
  await page.clock.fastForward(50_000);
  await expect(page.getByRole("alert")).toContainText("Ada did not answer within a minute.");
  await axeClean(page, "a failure");
  await page.getByRole("button", { name: "Ask again" }).click();
  await expect(page.getByRole("alert")).toContainText("The program that speaks for them did not respond");
  await page.getByRole("button", { name: "Ask again" }).click();
  await expect(page.getByRole("alert")).toContainText("The town’s server does not know Ada.");
  await expect(page.getByRole("button", { name: "Ask again" })).toHaveCount(0);
});

test("how they feel about you is said when it turns, and not as a number", async ({ page }) => {
  let trust = 48;
  await page.route("**/api/chat/resident-a", (route) => { trust += 4; return route.fulfill({ json: { response: `Answer at ${trust}`, trust } }); });
  await page.route("**/api/chat/relationships/fixture-player", (route) => route.fulfill({ json: { relationships: { "resident-a": { trust: 48, encounters: 9, last_chat_at: null, topics_discussed: [] } } } }));
  await openFixture(page);
  await page.getByRole("button", { name: "Open Ada", exact: true }).click();
  const input = page.getByRole("textbox", { name: "Say something to Ada" });
  for (const n of [1, 2]) {
    await input.fill(`Hello ${n}`);
    await input.press("Enter");
    await expect(said(page).getByText(`Answer at ${48 + 4 * n}`)).toBeVisible();
  }
  await expect(page.getByText("Ada counts you as a friend now.")).toHaveCount(1);
  await expect(page.locator(".chat-panel")).not.toContainText(/persuad|trust/i);
});

test("each visit writes down only what was said on it", async ({ page }) => {
  let calls = 0;
  await page.route("**/api/chat/resident-a", (route) => route.fulfill({ json: { response: `Reply ${++calls}` } }));
  await openFixture(page);
  const opener = page.getByRole("button", { name: "Open Ada", exact: true });
  const input = page.getByRole("textbox", { name: "Say something to Ada" });
  const written = page.getByLabel("Written down");
  await opener.click();
  await input.fill("First");
  await input.press("Enter");
  await expect(written).toHaveText("resident-a: First / Reply 1");
  await page.keyboard.press("Escape");
  await expect(opener).toBeFocused();
  await opener.click();
  await expect(said(page).getByText("Reply 1")).toBeVisible();
  await expect(written).toHaveText("resident-a:");
  await input.fill("Second");
  await input.press("Enter");
  await expect(written).toHaveText("resident-a: Second / Reply 2");
});
