#!/usr/bin/env node
/* ── build-story.mjs ─────────────────────────────────────────
 *
 * Cuts every recording a scenario ships into one story per town
 * (src/lib/story/types.ts) and commits them beside it:
 *
 *   scenarios/<id>/demo/<recording>.json   what happened
 *   scenarios/<id>/demo/notes.json         what a person wrote about it
 *   scenarios/<id>/demo/story/<feed>.<town>.json   ← this script
 *
 *   node scripts/build-story.mjs                    build everything
 *   node scripts/build-story.mjs nj11-2026          one scenario
 *   node scripts/build-story.mjs --check            fail if what is committed
 *                                                   is not a fresh build
 *   node scripts/build-story.mjs --read dover       print a town's story as a
 *            [--feed campaign]                      script, to be read aloud
 *
 * The storyteller itself is TypeScript, shared with the app; Node 22 strips
 * the types. No model is called and nothing is random: the same recording and
 * notes always give the same bytes.
 * ─────────────────────────────────────────────────────────── */

import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import * as nodeModule from "node:module";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { publicDemoEvents } from "./demo-events.mjs";

if (!process.features.typescript) throw new Error("build-story: this needs a Node that reads TypeScript (22.18 or newer)");
// The app is not marked as an ES module package, so say so for its TypeScript.
nodeModule.registerHooks?.({
  load: (url, context, next) => next(url, url.endsWith(".ts") ? { ...context, format: "module-typescript" } : context),
});
const { buildStories } = await import("../src/lib/story/build.ts");

const SCENARIOS_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "scenarios");
const json = (path) => JSON.parse(readFileSync(path, "utf8"));
const jsonFiles = (dir) => (existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith(".json")).sort() : []);

/** The recordings a package ships (the same list stage-demo.mjs stages). */
export function recordingsOf(dir) {
  const manifest = join(dir, "demo", "manifest.json");
  const feeds = existsSync(manifest) ? json(manifest).feeds : [{ id: "one-day", file: "simulation_cache.json" }];
  return feeds.filter((f) => existsSync(join(dir, "demo", f.file)));
}

/** Campaign days the calendar gives a role. */
function marksOf(campaign, events) {
  const marks = {};
  for (const e of campaign?.events ?? []) if (e.kind === "debate") marks[e.day] = "debate";
  for (const n of campaign?.news_schedule ?? []) if (/^early-voting/.test(n.news_id)) marks[n.day] ??= "early-vote";
  for (const e of events) {
    if (e.type !== "round_started" || typeof e.day !== "number") continue;
    if (campaign?.election_date && e.date === campaign.election_date) marks[e.day] = "election";
    if (campaign?.election_date && e.date > campaign.election_date) marks[e.day] = "after";
  }
  return marks;
}

/** A scenario package, reduced to what a story needs. */
export function readPackage(dir, events) {
  const config = json(join(dir, "scenario.json"));
  const roster = events.find((e) => e.type === "simulation_started")?.agents ?? [];
  const idOf = new Map(roster.map((a) => [a.name, a.id]));
  const personas = {};
  const agents = join(dir, "agents");
  for (const town of Object.keys(Object.fromEntries(roster.map((a) => [a.home_town ?? a.town, true]))).sort()) {
    if (!existsSync(join(agents, town))) continue;
    for (const file of readdirSync(join(agents, town)).filter((f) => f.endsWith(".md")).sort()) {
      const text = readFileSync(join(agents, town, file), "utf8");
      const name = /^name:\s*(.+)$/m.exec(text)?.[1].trim().replace(/^'(.*)'$/, "$1");
      if (name && idOf.has(name)) personas[idOf.get(name)] = text;
    }
  }
  const commonGround = ["context", "options", "towns"]
    .flatMap((sub) => jsonFiles(join(dir, sub)).map((f) => readFileSync(join(dir, sub, f), "utf8")))
    .concat(readFileSync(join(dir, "scenario.json"), "utf8")).join("\n");
  return {
    id: config.id ?? basename(dir),
    options: config.options.map(({ id, label, name }) => ({ id, label, name })),
    undecidedId: config.undecided?.id ?? "undecided",
    towns: jsonFiles(join(dir, "towns")).map((f) => ({ id: basename(f, ".json"), name: json(join(dir, "towns", f)).name })),
    decisionDay: config.campaign?.election_date ?? config.dates?.decision_day ?? null,
    marks: marksOf(config.campaign, events),
    personas,
    commonGround,
  };
}

export const storyFile = (feed, town) => `${feed}.${town}.json`;
/** One value to a line keeps a rebuilt story reviewable in a diff. */
export const storyText = (story) => `${JSON.stringify(story, null, 1)}\n`;

/** Every story of one scenario, as `{ file: text }`. */
export function buildScenario(dir) {
  const notesPath = join(dir, "demo", "notes.json");
  const notes = existsSync(notesPath) ? json(notesPath) : {};
  const out = {};
  for (const feed of recordingsOf(dir)) {
    // Cut exactly what will be staged: indices are only good for that.
    const events = publicDemoEvents(json(join(dir, "demo", feed.file)).events);
    const stories = buildStories(feed.id, events, readPackage(dir, events), notes);
    for (const [town, story] of Object.entries(stories)) out[storyFile(feed.id, town)] = storyText(story);
  }
  return out;
}

/* ── Reading one aloud ────────────────────────────────────── */

const clock = (ms) => `${String(Math.floor(ms / 60_000)).padStart(2)}:${String(Math.floor(ms / 1000) % 60).padStart(2, "0")}`;

/** A town's story as a script: when, where, who, what they say. */
export function script(story, names = {}) {
  const who = (id) => names[id] ?? id;
  const out = [`${story.town}, ${story.scenario} (${story.feed})`, story.premise, `Leads: ${story.leads.map(who).join(", ")}. ${clock(story.ms).trim()} at 1x.`, ""];
  let t = 0;
  for (const s of story.steps) {
    const at = clock(t);
    if (s.kind === "pass") out.push(`${at}      . . .  (${(s.ms / 1000).toFixed(1)} s)`);
    if (s.kind === "card") {
      const day = story.days.find((d) => d.day === s.day);
      out.push("", `${at}  ═══ ${s.title}${s.line ? ` ─ ${s.line}` : ""}     [${day?.title}${day?.mark ? `, ${day.mark}` : ""}]`);
    }
    if (s.kind === "talk") {
      out.push("", `${at}  ▸ ${s.title}   (${s.people.map(who).join(", ")}; ${s.place}; on ${s.topic}${s.turned ? `; turns ${who(s.turned)}` : ""}; #${s.from} ${s.id})`);
      if (s.setup) out.push(`           | ${s.setup}`);
      for (const l of s.lines) {
        out.push(`         ${who(l.agentId)}${l.key ? " *" : ""}${l.gesture ? ` (${l.gesture})` : ""}: ${l.pages.join("\n            ")}`);
        if (l.gloss) out.push(`            [${l.gloss.join(" / ")}]`);
      }
      if (s.after) out.push(`           | ${s.after}`);
      out.push("");
    }
    if (s.kind === "turn") {
      out.push("", `${at}  ◐ ${s.title}   (${s.was} → ${s.now}; #${s.at})`);
      if (s.setup) out.push(`           | ${s.setup}`);
      if (s.after) out.push(`           | ${s.after}`);
      for (const c of s.because) out.push(`           because ${c.kind}${c.agentId ? ` ${who(c.agentId)}` : ""} ${c.weight}: ${c.note}`);
      out.push("");
    }
    if (s.kind === "news") out.push("", `${at}  ▤ ${s.headline}`, `           | ${s.title}`, ...(s.reaction ? [`         ${who(s.reaction.agentId)}: ${s.reaction.text}`] : []), "");
    if (s.kind === "vote") out.push(`${at}  ☐ ${s.title}${s.eligible ? "" : "  (no vote)"}${s.reason ? `\n         ${who(s.agentId)}: ${s.reason}` : ""}`);
    if (s.kind === "count") out.push("", `${at}  ■ ${s.title}`, ...s.closing.map((c) => `         ${who(c.agentId)}: ${c.text}`), "");
    t += s.ms;
  }
  const scenes = story.steps.filter((s) => s.kind !== "pass" && s.kind !== "card");
  out.push(`${clock(t)}  end. ${scenes.length} scenes: ${["talk", "turn", "news", "vote", "count"].map((k) => `${scenes.filter((s) => s.kind === k).length} ${k}`).join(", ")}.`);
  return out.join("\n");
}

/* ── The command ──────────────────────────────────────────── */

function main(argv) {
  const flag = (name) => (argv.includes(name) ? argv[argv.indexOf(name) + 1] : undefined);
  const town = flag("--read");
  const only = argv.filter((a, i) => !a.startsWith("--") && !["--read", "--feed"].includes(argv[i - 1]));
  const ids = readdirSync(SCENARIOS_DIR).sort().filter((id) => existsSync(join(SCENARIOS_DIR, id, "scenario.json")) && (only.length === 0 || only.includes(id)));

  if (town) {
    for (const id of ids) {
      const dir = join(SCENARIOS_DIR, id);
      for (const feed of recordingsOf(dir).filter((f) => f.id === (flag("--feed") ?? "campaign"))) {
        const path = join(dir, "demo", "story", storyFile(feed.id, town));
        if (!existsSync(path)) continue;
        const roster = json(join(dir, "demo", feed.file)).events.find((e) => e.type === "simulation_started").agents;
        console.log(script(json(path), Object.fromEntries(roster.map((a) => [a.id, a.name.replace(/^.*"(.+)"/, "$1")]))));
      }
    }
    return;
  }

  let stale = 0;
  for (const id of ids) {
    const dir = join(SCENARIOS_DIR, id, "demo", "story");
    const built = buildScenario(join(SCENARIOS_DIR, id));
    const known = existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith(".json")) : [];
    if (argv.includes("--check")) {
      for (const [file, text] of Object.entries(built)) if (!known.includes(file) || readFileSync(join(dir, file), "utf8") !== text) { stale++; console.error(`build-story: ${id}/demo/story/${file} is not a fresh build`); }
      for (const file of known) if (!(file in built)) { stale++; console.error(`build-story: ${id}/demo/story/${file} belongs to no recording`); }
      continue;
    }
    mkdirSync(dir, { recursive: true });
    for (const file of known) if (!(file in built)) rmSync(join(dir, file));
    for (const [file, text] of Object.entries(built)) {
      writeFileSync(join(dir, file), text);
      const { steps, ms } = JSON.parse(text);
      const n = (k) => steps.filter((s) => s.kind === k).length;
      console.log(`build-story: ${id}/${basename(file, ".json")}: ${clock(ms).trim()}, ${n("talk")} talks, ${n("turn")} changes of mind, ${n("news")} headlines, ${n("vote")} at the polls, ${(Buffer.byteLength(text) / 1024).toFixed(0)} KB`);
    }
  }
  if (stale > 0) throw new Error(`${stale} stale ${stale === 1 ? "story" : "stories"}: run node frontend/scripts/build-story.mjs`);
  if (argv.includes("--check")) console.log("build-story: what is committed is a fresh build");
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    main(process.argv.slice(2));
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  }
}
