import assert from "node:assert/strict";
import {
  mkdirSync,
  readFileSync,
  mkdtempSync,
  renameSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";

import { FEED_MAX_EVENTS, stageDemos } from "./stage-demo.mjs";

const CORE_NOTICE =
  "Township is a simulation, not a poll. Its outputs do not measure real public opinion and must never be presented as if they do.";

function writeJson(path, value) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, JSON.stringify(value));
}

function fixture() {
  const root = mkdtempSync(join(tmpdir(), "township-stage-demo-"));
  const scenariosDir = join(root, "scenarios");
  const packageDir = join(scenariosDir, "safe-scenario");
  const outDir = join(root, "out");
  mkdirSync(packageDir, { recursive: true });
  writeJson(join(packageDir, "demo", "simulation_cache.json"), {
    schema_version: 1,
    privacy_version: 1,
    events: [{ type: "simulation_started", agents: [], towns: [] }],
    district_summary: null,
  });
  writeJson(join(packageDir, "scenario.json"), {
    id: "safe-scenario",
    title: "Safe Scenario",
    question: "What should happen?",
    kind: "vote",
    options: [{ id: "yes", name: "Yes", label: "Yes", color: "#123456" }],
    undecided: { id: "undecided", label: "Undecided", color: "#999999" },
    town_order: ["harbor"],
    round_plan: [{ round: 1, phases: ["seed"] }],
    issues: [
      { id: "roads", label: "Roads and upkeep", keywords: ["road", "bridge"] },
      { id: "trust", label: "Trust" },
    ],
    responsible_use: {
      core_notice: CORE_NOTICE,
      residents_notice: "Residents are fictional.",
      subjects_notice: "Subjects are documented.",
      outputs_notice: "Outputs are synthetic.",
    },
  });
  writeJson(join(packageDir, "towns", "harbor.json"), {
    name: "Harbor",
    landmarks: [],
  });
  writeJson(join(packageDir, "god-scenarios.json"), []);
  return { root, scenariosDir, packageDir, outDir };
}

test("stageDemos stages a current contained package", () => {
  const value = fixture();
  try {
    const result = stageDemos({ scenariosDir: value.scenariosDir, outDir: value.outDir });
    assert.equal(result.default, "safe-scenario");
    assert.deepEqual(result.scenarios, ["safe-scenario"]);
    // Without a demo manifest the classic cache is the one (flagship) feed,
    // served at both the feed address and the classic <id>.json.
    assert.deepEqual(result.feeds["safe-scenario"].map((f) => [f.id, f.file, f.flagship, f.events]), [
      ["one-day", "safe-scenario--one-day.json", true, 1],
    ]);
    assert.equal(
      readFileSync(join(value.outDir, "safe-scenario.json"), "utf8"),
      readFileSync(join(value.outDir, "safe-scenario--one-day.json"), "utf8"),
    );
    // The staged bootstrap mirrors /api/scenario, round plan included.
    const payload = JSON.parse(readFileSync(join(value.outDir, "safe-scenario-scenario.json"), "utf8"));
    assert.equal(payload.total_rounds, 1);
    assert.deepEqual(payload.round_plan, [{ round: 1, phases: ["seed"], clock: "12:00" }]);
    assert.deepEqual(payload.issues, [
      { id: "roads", label: "Roads and upkeep", keywords: ["road", "bridge"] },
      { id: "trust", label: "Trust", keywords: [] },
    ]);
  } finally {
    rmSync(value.root, { recursive: true, force: true });
  }
});

const escapedInputs = [
  ["scenario package", "package"],
  ["demo cache", "demo/simulation_cache.json"],
  ["manifest", "scenario.json"],
  ["town", "towns/harbor.json"],
  ["God preset", "god-scenarios.json"],
];

for (const [label, relativePath] of escapedInputs) {
  test(`stageDemos refuses an escaping ${label} symlink`, () => {
    const value = fixture();
    const outside = join(value.root, `outside-${label.replaceAll(" ", "-")}.json`);
    try {
      if (relativePath === "package") {
        const realPackage = join(value.root, "outside-package");
        renameSync(value.packageDir, realPackage);
        symlinkSync(realPackage, value.packageDir, "dir");
      } else {
        const target = join(value.packageDir, relativePath);
        renameSync(target, outside);
        symlinkSync(outside, target);
      }
      assert.throws(
        () => stageDemos({ scenariosDir: value.scenariosDir, outDir: value.outDir }),
        (error) => {
          assert.match(error.message, /symbolic link|stay within/);
          assert.equal(error.message.includes(outside), false);
          return true;
        },
      );
    } finally {
      rmSync(value.root, { recursive: true, force: true });
    }
  });
}

test("stageDemos refuses an unversioned legacy demo", () => {
  const value = fixture();
  try {
    writeJson(join(value.packageDir, "demo", "simulation_cache.json"), {
      events: [{ type: "simulation_started", agents: [], towns: [] }],
    });
    assert.throws(
      () => stageDemos({ scenariosDir: value.scenariosDir, outDir: value.outDir }),
      /predates the private-player boundary/,
    );
  } finally {
    rmSync(value.root, { recursive: true, force: true });
  }
});


test("a demo manifest stages every recording, marks the flagship, and keeps the classic address", () => {
  const value = fixture();
  try {
    writeJson(join(value.packageDir, "demo", "campaign_cache.json"), {
      schema_version: 1,
      privacy_version: 1,
      events: [
        { type: "simulation_started", agents: [], towns: [] },
        { type: "round_started", round: 0, total_rounds: 1, day: 1 },
      ],
      district_summary: null,
    });
    writeJson(join(value.packageDir, "demo", "manifest.json"), {
      feeds: [
        { id: "one-day", file: "simulation_cache.json", label: "One day" },
        { id: "campaign", file: "campaign_cache.json", label: "The campaign", flagship: true },
      ],
    });
    const result = stageDemos({ scenariosDir: value.scenariosDir, outDir: value.outDir });
    assert.deepEqual(result.feeds["safe-scenario"].map((f) => [f.id, f.flagship, f.events]), [
      ["one-day", false, 1],
      ["campaign", true, 2],
    ]);
    const manifest = JSON.parse(readFileSync(join(value.outDir, "manifest.json"), "utf8"));
    assert.deepEqual(manifest.feeds, result.feeds);
    // An address that only names a town still finds its scenario.
    assert.deepEqual(manifest.towns, { "safe-scenario": ["harbor"] });
    // the flagship answers at <id>.json
    const classic = JSON.parse(readFileSync(join(value.outDir, "safe-scenario.json"), "utf8"));
    assert.equal(classic.feed_id, "campaign");
    assert.equal(classic.events.length, 2);
  } finally {
    rmSync(value.root, { recursive: true, force: true });
  }
});

test("a recording over the player's event budget is refused", () => {
  const value = fixture();
  try {
    const events = Array.from({ length: FEED_MAX_EVENTS + 1 }, () => ({ type: "world_clock_tick", hour: 8, minute: 0 }));
    writeJson(join(value.packageDir, "demo", "simulation_cache.json"), {
      schema_version: 1,
      privacy_version: 1,
      events,
      district_summary: null,
    });
    assert.throws(
      () => stageDemos({ scenariosDir: value.scenariosDir, outDir: value.outDir }),
      /budget is 16000/,
    );
  } finally {
    rmSync(value.root, { recursive: true, force: true });
  }
});

test("a demo manifest with a bad feed id or file is refused", () => {
  const value = fixture();
  try {
    writeJson(join(value.packageDir, "demo", "manifest.json"), {
      feeds: [{ id: "Bad Id", file: "simulation_cache.json", label: "x" }],
    });
    assert.throws(() => stageDemos({ scenariosDir: value.scenariosDir, outDir: value.outDir }), /unique slug/);
    writeJson(join(value.packageDir, "demo", "manifest.json"), {
      feeds: [{ id: "ok", file: "../scenario.json", label: "x" }],
    });
    assert.throws(() => stageDemos({ scenariosDir: value.scenariosDir, outDir: value.outDir }), /inside demo/);
  } finally {
    rmSync(value.root, { recursive: true, force: true });
  }
});

/* ── In pieces: days, and the towns' cuts ─────────────────── */

const speech = (agent_id, text) => ({ type: "agent_speech", agent_id, agent_name: agent_id, town: "harbor", text, location: "Pier" });
const round = (n, day, date) => ({ type: "round_started", round: n, total_rounds: 3, town: "harbor", day, date });
const TWO_DAYS = [
  { type: "simulation_started", agents: [{ id: "ana", name: "Ana" }, { id: "ben", name: "Ben" }], towns: ["harbor"] },
  { type: "weather_changed", weather: "clear", town: "harbor" },
  round(0, 1, "2026-05-01"),
  { type: "agent_moved", agent_id: "ana", town: "harbor", to_location: "Pier" },
  speech("ana", "Eleven loose boards."),
  round(1, 1, "2026-05-01"),
  // The second day's sky changes before its first round is called.
  { type: "weather_changed", weather: "fog", town: "harbor" },
  round(2, 2, "2026-05-02"),
  { type: "opinion_changed", agent_id: "ben", town: "harbor", new_opinion: { candidate: "yes" } },
];
const CUT = {
  version: 1, scenario: "safe-scenario", feed: "one-day", town: "harbor", events: TWO_DAYS.length,
  steps: [
    { kind: "card", from: 0, to: 3, ms: 2000 },
    { kind: "talk", from: 3, to: 5, ms: 4000, lines: [{ at: 4, agentId: "ana", pages: ["Eleven loose boards."] }] },
    { kind: "pass", from: 5, to: 8, ms: 3000 },
    { kind: "turn", from: 8, to: 9, ms: 3000, at: 8, agentId: "ben" },
  ],
};

/** The fixture with a two-day recording, staged, and what came out. */
function staged(events, story, check) {
  const value = fixture();
  try {
    writeJson(join(value.packageDir, "demo", "simulation_cache.json"), { schema_version: 1, privacy_version: 1, events, district_summary: null });
    if (story) writeJson(join(value.packageDir, "demo", "story", "one-day.harbor.json"), story);
    const stage = () => stageDemos({ scenariosDir: value.scenariosDir, outDir: value.outDir });
    const read = (name) => JSON.parse(readFileSync(join(value.outDir, name), "utf8"));
    check({ ...value, stage, read });
  } finally {
    rmSync(value.root, { recursive: true, force: true });
  }
}

test("a recording is also staged a day at a time", () => {
  staged(TWO_DAYS, null, ({ stage, read, outDir }) => {
    stage();
    const index = read("safe-scenario--one-day.index.json");
    const size = (file) => readFileSync(join(outDir, file)).length;
    assert.deepEqual(index, {
      version: 1, scenario: "safe-scenario", feed: "one-day", events: 9,
      chunks: [
        { file: "safe-scenario--one-day.d00.json", from: 0, to: 6, day: 1, date: "2026-05-01", bytes: size("safe-scenario--one-day.d00.json") },
        { file: "safe-scenario--one-day.d01.json", from: 6, to: 9, day: 2, date: "2026-05-02", bytes: size("safe-scenario--one-day.d01.json") },
      ],
      roster: TWO_DAYS[0].agents, firstLine: 4, stories: {},
    });
    // The pieces are the whole, and the whole is still there for tools.
    assert.deepEqual(index.chunks.flatMap((c) => read(c.file)), read("safe-scenario--one-day.json").events);
    assert.deepEqual(read("safe-scenario.json").events, TWO_DAYS);
  });
});

test("a recording without a calendar is one piece, and may hold no speech", () => {
  staged([TWO_DAYS[0], { type: "round_started", round: 0, total_rounds: 1 }], null, ({ stage, read }) => {
    stage();
    const index = read("safe-scenario--one-day.index.json");
    assert.deepEqual(index.chunks.map((c) => [c.from, c.to, c.day, c.date]), [[0, 2, null, null]]);
    assert.equal(index.firstLine, -1);
  });
});

test("a town's cut is staged beside the recording it was made from", () => {
  staged(TWO_DAYS, CUT, ({ stage, read }) => {
    stage();
    assert.deepEqual(read("safe-scenario--one-day.index.json").stories, { harbor: "safe-scenario--one-day.story.harbor.json" });
    assert.deepEqual(read("safe-scenario--one-day.story.harbor.json"), CUT);
  });
});

test("the index says who has no vote, whether or not the recording gets to voting", () => {
  staged(TWO_DAYS, { ...CUT, cannotVote: ["ben"] }, ({ stage, read }) => {
    stage();
    assert.deepEqual(read("safe-scenario--one-day.index.json").cannotVote, ["ben"]);
  });
});

const steps = (change) => ({ ...CUT, steps: CUT.steps.map((s) => ({ ...s, ...change(s) })) });
for (const [what, story, why] of [
  ["made from an earlier recording", { ...CUT, events: 8 }, /was cut from 8 events and the recording has 9; rebuild it with node frontend\/scripts\/build-story\.mjs/],
  ["of another town", { ...CUT, town: "hill" }, /says it is safe-scenario\/one-day\/hill/],
  ["with a hole in it", steps((s) => (s.from === 5 ? { from: 6 } : {})), /leaves a gap at event 5/],
  ["that stops early", { ...CUT, steps: CUT.steps.slice(0, 3) }, /ends at event 8 of 9/],
  ["with words in the wrong mouth", steps((s) => (s.lines ? { lines: [{ ...s.lines[0], agentId: "ben" }] } : {})), /quotes ben at event 4, where they say nothing/],
  ["that changes the wrong mind", steps((s) => (s.kind === "turn" ? { agentId: "ana" } : {})), /has ana changing their mind at event 8/],
  ["from some later version", { ...CUT, version: 2 }, /is not a story this player reads/],
]) {
  test(`staging refuses a cut ${what}`, () => {
    staged(TWO_DAYS, story, ({ stage }) => assert.throws(stage, why));
  });
}

test("staging refuses a cut that is a link to somewhere else", () => {
  staged(TWO_DAYS, CUT, ({ root, packageDir, stage }) => {
    const target = join(packageDir, "demo", "story", "one-day.harbor.json");
    renameSync(target, join(root, "elsewhere.json"));
    symlinkSync(join(root, "elsewhere.json"), target);
    assert.throws(stage, /must not be a symbolic link/);
  });
});

test("the recordings that ship are staged whole, with a cut for every town whose days agree with the feed's", () => {
  const outDir = mkdtempSync(join(tmpdir(), "township-stage-demo-"));
  try {
    const { feeds } = stageDemos({ outDir });
    const read = (name) => JSON.parse(readFileSync(join(outDir, name), "utf8"));
    // The API names the same issues out of the same file (tests/test_scenario_contract.py).
    for (const scenario of Object.keys(feeds)) {
      const manifest = JSON.parse(readFileSync(new URL(`../../scenarios/${scenario}/scenario.json`, import.meta.url), "utf8"));
      assert.deepEqual(read(`${scenario}-scenario.json`).issues, manifest.issues);
    }
    for (const [scenario, list] of Object.entries(feeds)) for (const { id, file, events } of list) {
      const index = read(file.replace(/\.json$/, ".index.json"));
      assert.equal(index.events, events);
      assert.equal(index.chunks.at(-1).to, events);
      const towns = read(file).events.find((e) => e.type === "simulation_started").towns;
      assert.deepEqual(Object.keys(index.stories).sort(), [...towns].sort(), `${scenario}/${id}`);
      for (const story of Object.values(index.stories)) assert.deepEqual(read(story).days.map((d) => d.at), index.chunks.map((c) => c.from), story);
    }
  } finally {
    rmSync(outDir, { recursive: true, force: true });
  }
});
