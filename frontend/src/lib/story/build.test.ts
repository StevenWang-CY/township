import { describe, expect, it } from "vitest";
import { buildStories, canVote } from "./build.ts";
import { isVerbatim } from "./cut.ts";
import { DECK, PACK, Tape, from, harbor } from "./fixture.ts";
import type { Notes, SceneNote, TownNotes } from "./notes.ts";
import { TIMES } from "./pace.ts";
import { isScene, type StoryScene, type TalkStep, type TownStory, type TurnStep } from "./types.ts";

const build = (notes: Notes = {}, tape = harbor()): Record<string, TownStory> => buildStories("days", tape.events, PACK, notes);
const noted = (town: TownNotes): Notes => ({ recordings: { days: { harbor: town } } });
const cut = (scenes: SceneNote[], more: TownNotes = {}) => build(noted({ scenes, ...more })).harbor;
/** Where the first two lines of the first talk are, and Ben's change of mind. */
const [COUNTED, NINE] = harbor().events.flatMap((e, i) => (e.type === "agent_speech" ? [i] : []));
const BEN = harbor().events.findIndex((e) => e.type === "opinion_changed");
const of = <K extends StoryScene["kind"]>(story: TownStory, kind: K) => story.steps.filter((s): s is Extract<StoryScene, { kind: K }> => s.kind === kind);

describe("a story cut without notes", () => {
  const { harbor: story, hill } = build();

  it("covers the recording once, in order, for every town", () => {
    for (const s of [story, hill]) {
      let at = 0;
      for (const step of s.steps) {
        expect(step.from).toBe(at);
        expect(step.to).toBeGreaterThan(step.from);
        at = step.to;
      }
      expect(at).toBe(s.events);
      expect(s.ms).toBe(s.steps.reduce((n, step) => n + step.ms, 0));
    }
  });

  it("is the same story every time, and leaves the recording as it was", () => {
    const tape = harbor();
    const before = JSON.stringify(tape.events);
    expect(JSON.stringify(build({}, tape))).toBe(JSON.stringify(build()));
    expect(JSON.stringify(tape.events)).toBe(before);
  });

  it("stages the talk before the change of mind it caused, and says whose", () => {
    const [ben] = of(story, "turn");
    const boards = of(story, "talk")[0];
    expect(boards).toMatchObject({ id: "boards", turned: "ben", turnAt: ben.at, people: ["ana", "ben"] });
    expect(boards.from).toBeLessThan(ben.from);
    // What sent him the other way was louder. It is not the reason.
    expect(ben.because.map((c) => c.agentId)).toEqual(["ana", "nia"]);
    expect(ben.setup).toMatch(/Ana/);
    expect(ben.setup).not.toMatch(/Nia/);
  });

  it("marks the line the change points back to, spoken by the other person", () => {
    const [key] = of(story, "talk")[0].lines.filter((l) => l.key);
    expect(key.agentId).toBe("ana");
    expect(key.pages.join(" ")).toContain("eleven loose boards");
  });

  it("shows a change whose cause was over the phone, and does not show the phone", () => {
    expect(of(story, "turn").map((t) => t.agentId)).toEqual(["ben", "ana"]);
    expect(of(story, "talk").map((t) => t.id)).toEqual(["boards", "ballot"]);
  });

  it("quotes only what was said, by whoever said it", () => {
    const { events } = harbor();
    for (const line of of(story, "talk").flatMap((t) => t.lines)) {
      const e = events[line.at];
      expect(e.type === "agent_speech" && e.agent_id).toBe(line.agentId);
      for (const page of line.pages) expect(isVerbatim(page, e.type === "agent_speech" ? e.text : "")).toBe(true);
    }
  });

  it("does not stand somebody at a ballot box they have no right to", () => {
    expect(of(story, "vote").map((v) => [v.agentId, v.eligible, v.title])).toEqual([
      ["cat", false, "Cat had no vote to cast."], ["ben", true, "Ben voted at seven in the morning."], ["ana", true, "Ana voted at noon."],
    ]);
    // Said whether or not anybody in the recording got as far as voting.
    expect(story.cannotVote).toEqual(["cat"]);
    expect(hill.cannotVote).toBeUndefined();
  });

  it("knows a blank ballot from an empty place in line", () => {
    const tape = new Tape().beat(1, "2026-05-01", "early", 7).bustle().vote("ana", null, "Did not make it to the polls.").bustle(3).vote("ben", null, "Could not choose, so I left it blank.").bustle(2);
    expect(of(build({}, tape).harbor, "vote").map((v) => [v.title, v.absent ?? false])).toEqual([
      ["Ana did not make it to the polls.", true], ["Ben left the ballot blank.", false],
    ]);
  });

  it("lets nobody say the same thing twice", () => {
    const quotes = [...of(story, "news").map((n) => n.reaction?.text), ...of(story, "vote").map((v) => v.reason), ...of(story, "count")[0].closing.map((c) => c.text)].filter(Boolean);
    expect(new Set(quotes).size).toBe(quotes.length);
  });

  it("gives a quiet day a page and a little light", () => {
    const day = story.days.find((d) => d.day === 3);
    const today = story.steps.filter((s) => s.from >= (day?.at ?? 0) && s.from < (story.days.find((d) => d.day === 4)?.at ?? 0));
    expect(today.map((s) => s.kind)).toEqual(["card", "pass"]);
    expect(today[1].ms).toBe(TIMES.quietDay);
  });

  it("leaves room after a change of mind", () => {
    const i = story.steps.findIndex((s) => s.kind === "turn");
    expect(story.steps[i - 1]).toMatchObject({ kind: "pass", ms: TIMES.sinkIn });
    expect(story.steps[i + 1].kind).toBe("pass");
    expect(story.steps[i + 1].ms).toBeGreaterThan(TIMES.dusk);
  });

  it("introduces the town without naming a side", () => {
    expect(story.premise).toBe("Ana, Ben and Cat live in Harbor. Three days to decide. Not all of them have made up their minds.");
    expect(hill.premise).toMatch(/^Dan lives in Hill\./);
    expect(story.leads).toEqual(["ana", "ben", "cat"]);
  });

  it("keeps the count of everybody, beat by beat", () => {
    for (const p of story.river) expect(Object.values(p.counts).reduce((a, b) => a + b, 0)).toBe(4);
    expect(story.river[0]).toMatchObject({ at: 0, counts: { park: 1, pier: 1, undecided: 2 } });
    expect(story.river.at(-1)?.counts).toEqual({ park: 2, pier: 2 });
  });
});

describe("an editor's notes", () => {
  it("win over the templates, and are set in type", () => {
    const story = cut([
      { talk: "boards", title: "Ana counted the boards", setup: "Ana had been out on the deck since six.", say: [[COUNTED, "I counted eleven loose boards on that deck this morning."], [NINE, "Eleven? I only ever counted nine."]], key: COUNTED },
      { turn: BEN, title: "Ben looked down", setup: "\"I looked down this morning,\" Ben said.", after: "He was for the pier." },
      { vote: "ben", title: "Ben voted first.", quote: "I stopped counting at eleven, same as Ana said." },
      { count: true, title: "Harbor counted.", closing: [{ who: "cat", quote: ["I heard the horn at four in the morning", "My father did that."], gloss: ["One.", "Two."] }] },
    ], { premise: "Ana counts boards.", days: { 1: { title: "Eleven boards", line: "It didn't rain." } } });
    expect(story.premise).toBe("Ana counts boards.");
    expect(story.days[0].title).toBe("Eleven boards");
    expect(story.steps[0]).toMatchObject({ kind: "card", line: "It didn’t rain." });
    const talk = of(story, "talk")[0];
    expect(talk).toMatchObject({ title: "Ana counted the boards", setup: "Ana had been out on the deck since six.", turned: "ben" });
    expect(talk.after).toBeUndefined();
    expect(talk.lines.map((l) => [l.agentId, l.pages, l.key ?? false])).toEqual([
      ["ana", ["I counted eleven loose boards on that deck this morning."], true], ["ben", ["Eleven? I only ever counted nine."], false],
    ]);
    expect(of(story, "turn")[0]).toMatchObject({ title: "Ben looked down", setup: "“I looked down this morning,” Ben said.", after: "He was for the pier." });
    expect(of(story, "count")[0].closing).toEqual([
      { agentId: "cat", text: "I heard the horn at four in the morning. My father did that.", pages: ["I heard the horn at four in the morning.", "My father did that."], gloss: ["One.", "Two."], ms: expect.any(Number) },
    ]);
  });

  it("may tell a cause in the narrator's words, leave one out, and never add one", () => {
    const told = cut([{ turn: BEN, because: [["ana", "Ana had counted eleven boards, and he'd counted nine."]] }]);
    expect(of(told, "turn")[0].because).toMatchObject([{ kind: "talk", agentId: "ana", talkId: "boards", note: "Ana had counted eleven boards, and he’d counted nine." }]);
    const ana = harbor().events.findLastIndex((e) => e.type === "opinion_changed" && e.agent_id === "ana");
    expect(of(cut([{ turn: ana, because: [] }]), "turn").find((t) => t.at === ana)?.because).toEqual([]);
    expect(() => cut([{ turn: BEN, because: [["nia", "Nia had seen the pier."]] }])).toThrow(/the talk that led to it/);
    expect(() => cut([{ turn: BEN, because: [["cat", "Cat heard the horn."]] }])).toThrow(/does not say that cat/);
    expect(() => cut([{ turn: BEN, because: [["ana", "x".repeat(200)]] }])).toThrow(/at most/);
    expect(() => cut([{ turn: BEN, because: [["ana", "Ana said “the pier is falling into the sea”."]] }])).toThrow(/word for word/);
  });

  it("can be the whole cut, except that no change of mind may be left out", () => {
    const story = cut([{ vote: "ana" }], { complete: true });
    expect(of(story, "turn").map((t: TurnStep) => t.agentId)).toEqual(["ben", "ana"]);
    expect(of(story, "talk").map((t: TalkStep) => t.id)).toEqual(["boards"]);
    expect([of(story, "news").length, of(story, "vote").length]).toEqual([0, 1]);
  });

  it("can let two people meet without a word", () => {
    const tape = harbor();
    // Everything they said was the engine's own phrasing. That they met is true.
    for (const at of [COUNTED, NINE]) Object.assign(tape.events[at], { text: "Honestly, taxes is the thing, and I don't hear a real answer on it from anyone." });
    const [talk] = of(build(noted({ scenes: [{ talk: "boards", setup: "Ana found Ben on the deck.", say: [] }] }), tape).harbor, "talk");
    expect(talk).toMatchObject({ id: "boards", setup: "Ana found Ben on the deck.", lines: [] });
    expect(talk.ms).toBe(talk.lead + TIMES.wordless + TIMES.silence);
  });

  const refuses = (scene: SceneNote, why: RegExp) => expect(() => cut([scene])).toThrow(why);

  it("may not put words in anybody's mouth", () => {
    refuses({ talk: "boards", say: [[COUNTED, "I counted twelve loose boards"]] }, /not in the recording, word for word: "I counted twelve/);
    refuses({ talk: "boards", say: [[999, "I counted"]] }, /quotes a line that is not in this talk/);
    refuses({ turn: BEN, setup: "\"I never liked that pier,\" Ben said." }, /not in the recording, word for word/);
    refuses({ news: "fog", who: "cat", quote: "I slept fine." }, /not in the recording, word for word/);
    refuses({ news: "fog", who: "ben", quote: "Fog." }, /ben did not react to it/);
    refuses({ vote: "ben", quote: "Nine boards." }, /not in the recording, word for word/);
  });

  it("may not run across words that were left out of the recording, unless it says so", () => {
    const tape = harbor();
    const said = "I looked at the deck, […] and I counted eleven loose boards on it. […] Then I went home.";
    Object.assign(tape.events[COUNTED], { text: said });
    const say = (...pages: string[]) => build(noted({ scenes: [{ talk: "boards", say: [[COUNTED, ...pages]] }] }), tape).harbor;
    expect(() => say("I looked at the deck,", "and I counted eleven loose boards")).toThrow(/begin it with "… "/);
    expect(() => say("I looked at the deck, […] and I counted")).toThrow(/words were left out of the recording here/);
    expect(of(say("I looked at the deck,", "… and I counted eleven loose boards", "Then I went home."), "talk")[0].lines[0].pages)
      .toEqual(["I looked at the deck,", "… and I counted eleven loose boards.", "Then I went home."]);
  });

  it("does not give a reason that was left out", () => {
    const tape = harbor();
    const change = tape.events[BEN];
    if (change.type === "opinion_changed") change.influences = [from("boards", "ana", 0.5, "[…]"), from("boards", "ana", 0.4, "Ana counted eleven loose boards")];
    expect(of(build({}, tape).harbor, "turn")[0].because.map((c) => c.note)).toEqual(["Ana counted eleven loose boards"]);
  });

  it("credits whoever talked somebody out of a choice, in old recordings and new", () => {
    const letGo = (pushes: Parameters<Tape["turn"]>[4]) => {
      const tape = harbor();
      tape.beat(6, "2026-05-06", "morning", 8).talk("doubt", ["ben", "nia"], "Pier Diner", "the pier", [["nia", "Ben, the pier will cost twice that, and you know it."], ["ben", "Then I don't know what I'm for anymore."]])
        .turn("ben", "undecided", 40, "Nia did the sum in front of me.", pushes).bustle(3);
      return of(build({}, tape).harbor, "turn").find((t) => t.agentId === "ben" && t.now === "undecided")?.because.map((c) => c.note);
    };
    const [out, back] = ["Nia did the sum", "Ana still counts boards"];
    // Once, a push off a choice was filed as "away"; now "toward" is toward where they stand.
    expect(letGo([from("boards", "ana", 0.9, back, "toward"), from("doubt", "nia", 0.5, out, "away")])).toEqual([out, back]);
    expect(letGo([{ ...from("boards", "ana", 0.9, back, "away"), argument_id: "pier.boards" }, { ...from("doubt", "nia", 0.5, out, "toward"), argument_id: null }])).toEqual([out, back]);
  });

  it("may not stage what cannot be shown, or two things at once", () => {
    refuses({ talk: "phone" }, /cannot be staged in harbor/);
    refuses({ talk: "murmur" }, /cannot be staged in harbor/);
    refuses({ talk: "nowhere" }, /no conversation nowhere in harbor/);
    refuses({ news: "snow" }, /no headline snow in harbor/);
    refuses({ vote: "dan" }, /no ballot for dan/);
    refuses({ turn: 1 }, /nobody in harbor changes their mind at event 1/);
  });

  it("may not run long, or gloss half a line", () => {
    refuses({ talk: "boards", setup: "x".repeat(90) }, /90 characters, at most 84/);
    refuses({ talk: "boards", say: [[COUNTED, DECK]] }, /a page of \d+ characters/);
    refuses({ count: true, closing: [{ who: "cat", quote: ["I heard the horn at four in the morning", "My father did that."], gloss: "Once." }] }, /2 pages and 1 glosses/);
  });
});

describe("two things at once", () => {
  it("keeps to one scene, and the change of mind outranks a talk it interrupts", () => {
    const tape = new Tape().beat(1, "2026-05-01", "morning", 8).bustle();
    tape.talk("long", ["ana", "cat"], "Pier Diner", "the weather", [["ana", "It rained on my bread, Cat. All of it. I had it out on the sill for one minute."], ["cat", "You always leave it out, Ana. My sister does the same."]]);
    // The talk ends only after Ben has made up his mind.
    const end = tape.events.pop();
    tape.turn("ben", "pier", 60, "I walked down there and had a look for myself.", [from("long", "ana", 0.1, "Ana was on about bread")]);
    if (end) tape.events.push(end);
    tape.bustle();
    const { harbor: story } = build({}, tape);
    expect(story.steps.filter(isScene).map((s) => s.kind)).toEqual(["turn"]);
  });
});

describe("who may vote", () => {
  it("is what the persona file says, outright or in its own words", () => {
    expect(canVote("---\ncan_vote: false\n---\nYou follow every debate.")).toBe(false);
    expect(canVote("---\ncan_vote: true\n---\nYou cannot vote.")).toBe(true);
    expect(canVote("You have a green card. You cannot vote.")).toBe(false);
    expect(canVote("Unable to vote but deeply affected by it.")).toBe(false);
    expect(canVote("You tell your friends you can't vote based on fear.")).toBe(true);
    expect(canVote("You vote in every election.")).toBe(true);
  });
});
