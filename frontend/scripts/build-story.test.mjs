/* What is committed under scenarios/<id>/demo/story, held against the
 * recordings it was cut from. The rules of the storyteller itself are tested
 * on a small recording in src/lib/story/*.test.ts. */
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import { publicDemoEvents } from "./demo-events.mjs";

// The storyteller is TypeScript; an older Node can test everything but this.
const reads = Boolean(process.features.typescript);
const skip = reads ? false : "needs a Node that reads TypeScript";
const { buildScenario, readPackage, recordingsOf, storyFile } = reads ? await import("./build-story.mjs") : {};
const { buildStories } = reads ? await import("../src/lib/story/build.ts") : {};
const { cutLine } = reads ? await import("../src/lib/story/cut.ts") : {};

const SCENARIOS = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "scenarios");
const json = (path) => JSON.parse(readFileSync(path, "utf8"));
const scenarios = readdirSync(SCENARIOS).filter((id) => existsSync(join(SCENARIOS, id, "demo", "story"))).sort();

/** Every committed story with the recording behind it. */
const cuts = reads ? scenarios.flatMap((id) => recordingsOf(join(SCENARIOS, id)).flatMap((feed) => {
  const events = publicDemoEvents(json(join(SCENARIOS, id, "demo", feed.file)).events);
  const started = events.find((e) => e.type === "simulation_started");
  return started.towns.map((town) => ({
    name: `${id}, ${feed.id}, ${town}`, events, campaign: feed.id === "campaign", town,
    agents: new Map(started.agents.map((a) => [a.id, a])),
    story: json(join(SCENARIOS, id, "demo", "story", storyFile(feed.id, town))),
  }));
})) : [];

const scenes = (story) => story.steps.filter((s) => s.kind !== "pass" && s.kind !== "card");
const of = (story, kind) => story.steps.filter((s) => s.kind === kind);
/** Words only: the page is set in type and the recording is not, and a cut may
 *  end its sentence early or begin it late. */
const bare = (text) => text.replace(/\*+\([^)]*\)\*+/g, " ").replace(/[.,;:]+(?=["”’)])/g, "").replace(/[*“”"‘’']/g, "").replace(/…/g, "...").replace(/—/g, "--").replace(/ - /g, " -- ").replace(/\s+/g, " ").trim().replace(/[.,;:!?\s-]+$/, "").toLowerCase();
const captions = (s) => [s.setup, s.after, s.line, s.kind === "card" ? undefined : s.title].filter(Boolean);

/** Say which cut a complaint is about. */
function each(what, check, pick = () => true) {
  test(what, { skip }, () => {
    for (const cut of cuts.filter(pick)) {
      try { check(cut); } catch (error) { error.message = `${cut.name}: ${error.message}`; throw error; }
    }
  });
}

test("the committed stories are a fresh build, to the byte", { skip }, () => {
  for (const id of scenarios) {
    const dir = join(SCENARIOS, id);
    const built = buildScenario(dir);
    assert.deepEqual(readdirSync(join(dir, "demo", "story")).filter((f) => f.endsWith(".json")).sort(), Object.keys(built).sort());
    for (const [file, text] of Object.entries(built)) {
      assert.ok(readFileSync(join(dir, "demo", "story", file), "utf8") === text, `${id}/demo/story/${file} is stale: run node frontend/scripts/build-story.mjs`);
    }
    assert.ok(JSON.stringify(buildScenario(dir)) === JSON.stringify(built), `${id} came out differently the second time`);
  }
});

each("the steps cover the recording once, in order", ({ story, events }) => {
  let at = 0;
  for (const step of story.steps) {
    assert.equal(step.from, at);
    assert.ok(step.to > step.from && step.ms > 0);
    at = step.to;
  }
  assert.equal(at, events.length);
  assert.equal(story.events, events.length);
  assert.equal(story.ms, story.steps.reduce((n, s) => n + s.ms, 0));
});

each("every quote is in the recording, in the mouth of whoever said it", ({ story, events, agents }) => {
  for (const line of of(story, "talk").flatMap((t) => t.lines)) {
    const event = events[line.at];
    assert.equal(event.type, "agent_speech");
    assert.equal(event.agent_id, line.agentId);
    // A page may begin with an ellipsis that owns up to words passed over. Where
    // the recording itself has words missing ("[…]"), it must.
    const words = bare(event.text);
    let heard = 0;
    for (const page of line.pages) {
      const at = words.indexOf(bare(page.replace(/^… /, "")), heard);
      assert.ok(at >= 0, page);
      const passed = words.slice(heard, at);
      assert.ok(heard === 0 || !passed.includes("[...]") || /[.!?]/.test(passed.replaceAll("[...]", "")) || page.startsWith("… "), `nothing says that words are missing before: ${page}`);
      heard = at + bare(page.replace(/^… /, "")).length;
    }
  }
  const words = new Map([...agents.keys()].map((id) => [id, (agents.get(id).idle_thoughts ?? []).map(bare)]));
  for (const e of events) {
    if (e.type === "agent_speech") words.get(e.agent_id)?.push(bare(e.text));
    else if (e.type === "news_reaction") words.get(e.reaction.agent_id)?.push(bare(e.reaction.reasoning ?? ""));
    else if (e.type === "opinion_changed") words.get(e.agent_id)?.push(bare(e.new_opinion.reasoning ?? ""));
  }
  const said = (id, quote) => assert.ok(words.get(id).some((w) => w.includes(bare(quote))), `${id}: ${quote}`);
  for (const { reaction } of of(story, "news")) if (reaction) reaction.pages.forEach((p) => said(reaction.agentId, p));
  for (const vote of of(story, "vote")) if (vote.reason) said(vote.agentId, vote.reason);
  for (const { closing } of of(story, "count")) closing.forEach((c) => c.pages.forEach((p) => said(c.agentId, p)));
});

each("nothing is longer than there is time to read", ({ story }) => {
  for (const step of story.steps) for (const text of captions(step)) assert.ok(text.length <= 84, `${text.length}: ${text}`);
  for (const talk of of(story, "talk")) {
    assert.ok(talk.topic.length <= 34, talk.topic);
    for (const line of talk.lines) {
      const needs = line.pages.reduce((ms, p) => ms + Math.max(1500, 650 + (p.length / 17) * 1000 - 1), 0);
      assert.ok(line.ms >= needs, line.pages[0]);
      for (const page of line.pages) assert.ok(page.length <= 94, `${page.length}: ${page}`);
    }
  }
  for (const day of story.days) assert.ok(day.title.length <= 40, day.title);
  assert.ok(story.premise.length <= 240, `the premise is ${story.premise.length} characters`);
});

each("nothing on the page was meant for the program", ({ story, agents }) => {
  const read = [story.premise, ...story.days.map((d) => d.title)];
  for (const s of story.steps) {
    read.push(...captions(s), s.topic, s.headline, s.reason, s.reaction?.text);
    read.push(...(s.lines ?? []).flatMap((l) => l.pages), ...(s.because ?? []).map((c) => c.note), ...(s.closing ?? []).map((c) => c.text));
  }
  const ids = [...agents.keys()].filter((id) => id.includes("-"));
  for (const text of read.filter(Boolean)) {
    assert.doesNotMatch(text, /\b[a-z]+_[a-z_]+\b|\b(?:conv|news|persona):|undefined|\[object|<\/?[a-z]+>/, text);
    assert.doesNotMatch(text, /["']|\.\.\.|\*/, `not set in type: ${text}`);
    for (const id of ids) assert.ok(!text.includes(id), text);
  }
});

each("only written residents are staged, in their own words, in this town", ({ story, events, agents, town }) => {
  const at = new Map([...agents].map(([id, a]) => [id, a.town]));
  const talks = new Map(of(story, "talk").map((t) => [t.from, t]));
  events.forEach((e, i) => {
    if (e.type === "agent_moved") at.set(e.agent_id, e.town);
    const talk = talks.get(i);
    if (!talk) return;
    assert.equal(e.conversation?.id, talk.id);
    assert.equal(e.conversation.town, town);
    for (const id of talk.people) {
      assert.notEqual(agents.get(id).tier, "neighbor", id);
      assert.equal(at.get(id), town, `${id} was elsewhere when ${talk.id} began`);
    }
  });
});

each("nobody is stood at a ballot box they have no right to", ({ story }) => {
  const voteless = ["miguel-hernandez", "sofia-ramirez", "kantibhai-\"kanti\"-desai"];
  for (const vote of of(story, "vote")) assert.equal(vote.eligible, !voteless.includes(vote.agentId), vote.agentId);
});

each("every written resident's change of mind is told, after what caused it", ({ story, events, agents, town }) => {
  const turns = of(story, "turn");
  const last = new Map();
  events.forEach((e, i) => {
    if (e.type !== "opinion_changed") return;
    const who = agents.get(e.agent_id);
    const was = e.old_opinion?.candidate ?? last.get(e.agent_id);
    last.set(e.agent_id, e.new_opinion.candidate);
    if (!was || was === e.new_opinion.candidate || who.tier === "neighbor" || (who.home_town ?? who.town) !== town) return;
    const turn = turns.find((t) => t.at === i);
    assert.ok(turn, `${e.agent_id} at ${i}`);
    assert.deepEqual([turn.agentId, turn.was, turn.now], [e.agent_id, was, e.new_opinion.candidate]);
    assert.ok(turn.after || turn.setup, `nothing is said of ${e.agent_id} at ${i}`);
  });
  for (const talk of of(story, "talk").filter((t) => t.turned)) {
    const turn = turns.find((t) => t.at === talk.turnAt);
    assert.equal(turn?.agentId, talk.turned);
    assert.ok(turn.from >= talk.to);
    assert.ok(turn.because.some((c) => c.talkId === talk.id), `${talk.id} is not among the reasons`);
    assert.ok(talk.lines.some((l) => l.key), `${talk.id} has no line to remember`);
  }
});

test("a cause that can be shown is shown", { skip }, () => {
  // Overheard by a generated neighbor, or going on during another scene.
  const cannot = new Set(["dover 597", "randolph 1644"]);
  for (const { story, town } of cuts.filter((c) => c.campaign)) {
    const staged = new Map(of(story, "talk").map((t) => [t.turnAt, t]));
    for (const turn of of(story, "turn")) {
      const shown = staged.has(turn.at) || of(story, "news").some((n) => n.at < turn.at && turn.because[0]?.kind === "news");
      assert.equal(shown, !cannot.has(`${town} ${turn.at}`), `${town} ${turn.at}`);
    }
  }
});

each("scenes have room between them", ({ story }) => {
  let quiet = null;
  let before = null;
  for (const step of story.steps) {
    if (step.kind === "pass" || step.kind === "card") { if (quiet !== null) quiet += step.ms; continue; }
    if (before && quiet > 0) {
      const oneThing = (before.kind === "talk" && step.kind === "turn" && before.turned === step.agentId) || (before.kind === "vote" && step.kind === "vote");
      assert.ok(quiet >= (oneThing ? 3000 : 6000), `${quiet} ms before ${step.title}`);
    }
    before = step;
    quiet = 0;
  }
});

each("a campaign is an evening's watching, and opens on somebody talking", ({ story }) => {
  const minutes = story.ms / 60_000;
  assert.ok(minutes >= 8.5 && minutes <= 15, `${minutes.toFixed(1)} minutes`);
  let t = 0;
  for (const step of story.steps) {
    if (step.kind === "talk") { t += step.lead; break; }
    t += step.ms;
  }
  assert.ok(t <= 15_000, `the first words come after ${t} ms`);
  const election = story.days.findIndex((d) => d.mark === "election");
  const today = scenes(story).filter((s) => s.from >= story.days[election].at && s.from < story.days[election + 1].at);
  assert.ok(today.length >= 4);
  const count = today.at(-1);
  assert.equal(count.kind, "count");
  assert.ok(count.closing.length >= 3, "the count should end on people");
}, (cut) => cut.campaign);

each("the narrator does not repeat itself, or name a side before the story does", ({ story }) => {
  const told = story.steps.flatMap((s) => [s.setup, s.after, s.line]).filter(Boolean).filter((t) => !/^(?:He|She|They) \w+ .{0,30}$/.test(t));
  assert.equal(new Set(told).size, told.length, told.find((t, i) => told.indexOf(t) !== i));
  for (const s of scenes(story).filter((x) => x.was)) for (const side of [s.was, s.now]) assert.ok(!story.premise.toLowerCase().includes(side), `the premise names ${side}`);
});

test("a campaign nobody has written about still makes a story", { skip }, () => {
  const dir = join(SCENARIOS, "millbrook-budget");
  const events = publicDemoEvents(json(join(dir, "demo", "campaign_cache.json")).events);
  for (const story of Object.values(buildStories("campaign", events, readPackage(dir, events)))) {
    assert.ok(story.ms > 5 * 60_000 && story.ms < 13 * 60_000, `${story.town}: ${story.ms} ms`);
    assert.ok(of(story, "talk").length >= 4, story.town);
    for (const turn of of(story, "turn")) assert.ok(turn.after, `${story.town} at ${turn.at}`);
    for (const talk of of(story, "talk")) assert.ok(talk.lines.length >= 2 && talk.title.length <= 60, talk.id);
  }
});

test("any line anybody ever said can be cut on the spot, for a town that is live", { skip }, () => {
  for (const events of new Set(cuts.map((c) => c.events))) {
    for (const e of events) {
      if (e.type !== "agent_speech") continue;
      const cut = cutLine(e.text);
      if (!cut) continue;
      assert.ok(cut.pages.length > 0 && cut.pages.length <= 3, e.text);
      for (const page of cut.pages) {
        assert.ok(page.length <= 91, page); // ninety, and a full stop
        assert.ok(bare(e.text).includes(bare(page)), page);
        assert.doesNotMatch(page, /\brounds? (?:ago|\d)|\bphases?\b/i);
      }
    }
  }
});
