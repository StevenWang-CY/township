import { describe, expect, it } from "vitest";
import { initialState, replayReducer } from "../../hooks/useWebSocket";
import { displayNames } from "../../lib/story/names";
import type { TownStory } from "../../lib/story/types";
import { aheadFor } from "./ahead";
import { Chronicle, type Talk } from "./chronicle";
import { ballotWords, sinceThen, startTitle, turnTitle } from "./narrate";
import { afterTheQuote, buildRecord, byDay, stopAt } from "./record";
import type { SimulationEvent } from "../../types/messages";
import { ADA, AT, BUCKETS, EVENTS, NEWER, NOT_MINE, OPTIONS, ROSTER, START_OVER, WROTE } from "./testing/smallRun";

const lexicon = { optionIds: ["yes", "no"], optionLabel: (id: string) => OPTIONS[id] };
const stances = { ...lexicon, undecidedId: "undecided" };
const names = displayNames(Object.values(ROSTER));
const ada = names.ada;

function recordAt(before = EVENTS.length, id = "ada", events = EVENTS) {
  const state = events.slice(0, before).reduce((s, payload) => replayReducer(s, { type: "EVENT", payload }), initialState);
  return buildRecord(id, {
    chronicle: new Chronicle().absorb(events), history: state.opinionHistory[id] ?? [], before,
    written: ROSTER[id].tier !== "neighbor", lexicon, called: (who) => names[who]?.short,
  }, "undecided");
}

describe("the chronicle", () => {
  it("files a talk under everybody in it, both sides, whole", () => {
    const book = new Chronicle().absorb(EVENTS);
    for (const id of ["ada", "bo"]) {
      const [talk] = book.entriesOf(id) as Talk[];
      expect(talk).toMatchObject({ id: "c1", place: "Library", people: ["ada", "bo"], when: { date: "2027-03-01", beat: "morning" } });
      expect(talk.lines.map((l) => l.agentId)).toEqual(["bo", "ada"]);
      expect(talk.lines[0].text).toBe(BUCKETS);
    }
    expect(book.entriesOf("nia")).toEqual([]);
  });

  it("knows nothing yet of what comes after an index", () => {
    const book = new Chronicle().absorb(EVENTS);
    expect(book.entriesOf("ada", AT.talk)).toEqual([]);
    // Halfway through a talk there is one line, and nothing taken away.
    const [talk] = book.entriesOf("ada", AT.talk + 2) as Talk[];
    expect(talk).toMatchObject({ until: null, kept: {} });
    expect(talk.lines).toHaveLength(1);
    expect(book.ballotOf("ada", AT.ballot)).toBeNull();
  });

  it("does not leave two people talking for ever when a run breaks off", () => {
    const dropped = EVENTS.filter((e) => e.type !== "conversation_ended");
    const until = (events: SimulationEvent[]) => (new Chronicle().absorb(events).entriesOf("ada")[0] as Talk).until;
    // One beat of grace: in older recordings some talks run on into the next.
    const [, second, third] = dropped.flatMap((e, i) => (e.type === "round_started" ? [i] : []));
    expect(until(dropped.slice(0, second + 1))).toBeNull();
    expect(until(dropped)).toBe(third);
    // Stopping the run stops everybody at once.
    const stopped = dropped.slice(0, second);
    expect(until([...stopped, { type: "simulation_ended" } as SimulationEvent])).toBe(second);
  });

  it("knows whose turn it is when somebody is in two talks at one table", () => {
    const [talk, bo, ada] = EVENTS.slice(AT.talk);
    const plain = (e: SimulationEvent, text: string, over: object = {}) => ({ ...e, text, conversation_id: undefined, ...over }) as SimulationEvent;
    const second = { type: "conversation_started", conversation: { ...(talk as Extract<SimulationEvent, { type: "conversation_started" }>).conversation, id: "c9", participants: ["nia", "ada"] } } as SimulationEvent;
    const book = new Chronicle().absorb([
      talk, second, plain(ada, "Bo, hello."), plain(bo, "Ada."), plain(ada, "Nia, is it?", { agent_id: "nia" }), plain(ada, "It is."),
    ]);
    const said = Object.fromEntries((book.entriesOf("ada") as Talk[]).map((t) => [t.id, t.lines.map((l) => l.text)]));
    expect(said).toEqual({ c1: ["Bo, hello.", "Ada."], c9: ["Nia, is it?", "It is."] });
  });

  it("changes for a person only when something happens to them", () => {
    const book = new Chronicle().absorb(EVENTS);
    expect(book.versionOf("ada", AT.turn)).toBe(book.versionOf("ada", AT.turn - 1));
    expect(book.versionOf("ada", AT.turn + 1)).toBeGreaterThan(book.versionOf("ada", AT.turn));
    expect(book.versionOf("nia")).toBe(0);
  });

  it("goes on with a run that was picked up again, and starts a new book for another", () => {
    const start = (more: object) => ({ ...EVENTS[0], ...more }) as SimulationEvent;
    const told = (...after: SimulationEvent[]) => new Chronicle().absorb([start({ run_id: "r1" }), ...EVENTS.slice(1), ...after]);
    const whole = told().entriesOf("ada");
    expect(whole.length).toBeGreaterThan(0);
    expect(told(start({ run_id: "r1", resumed_from_day: 1 })).entriesOf("ada")).toEqual(whole);
    expect(told(start({ run_id: "r2", resumed_from_day: 1 })).entriesOf("ada")).toEqual([]);
    expect(told(start({ run_id: "r1" })).entriesOf("ada")).toEqual([]);
  });

  it("reads a live window as it moves on without losing what it has read", () => {
    const book = new Chronicle();
    for (let end = 1; end <= EVENTS.length; end++) {
      const start = Math.max(0, end - 3);
      book.absorb(EVENTS.slice(start, end), start);
    }
    expect(book.entriesOf("ada")).toEqual(new Chronicle().absorb(EVENTS).entriesOf("ada"));
  });
});

describe("one resident's record", () => {
  it("starts where they started, and turns on the sentence that did it", () => {
    const { start, turns } = recordAt();
    expect(startTitle(start!, ada, stances)).toBe("Ada started out undecided");
    expect(start!.thought).toBe("Nobody has told me what a roof costs.");
    expect(turns).toHaveLength(1);
    const [turn] = turns;
    expect(turnTitle(turn, ada, stances)).toBe("Ada came around to Repair");
    expect(turn.cause).toMatchObject({ kind: "talk", people: ["bo"], heard: { agentId: "bo" } });
    // Word for word, and only whole sentences.
    const heard = turn.cause.heard!.text.replace(/[’‘]/g, "'");
    expect(BUCKETS).toContain(heard);
    expect(heard).toMatch(/buckets/);
    expect(heard).toMatch(/[.!?]$/);
    expect(WROTE).toContain(turn.thought!.replace(/’/g, "'"));
    expect(turn.whole!.replace(/’/g, "'")).toBe(WROTE);
  });

  it("says how things have stood since, and what could still change them", () => {
    const record = recordAt(AT.surer + 1);
    expect(sinceThen(record, ada, stances)).toBe("Ada has stayed with Repair, and is surer now.");
    expect(record.latest?.dealbreaker).toBe("If the county pays for it, spend the money on books");
    expect(record.ballot).toBeNull();
  });

  it("ends at the ballot, or says why there was none", () => {
    const record = recordAt();
    expect(ballotWords(record, ada, true, stances)).toEqual({ title: "Ada voted for Repair", line: null, thought: null, said: null });
    expect(ballotWords(record, ada, false, stances)).toEqual({ title: "Ada could not vote", line: "Would have chosen Repair.", thought: null, said: null });
  });

  it("has something to show for somebody who has not said a word", () => {
    const record = recordAt(1, "nia");
    expect(record).toMatchObject({ start: null, turns: [], entries: [], ballot: null });
  });

  it("keeps days together, the latest first and each in its own order", () => {
    const days = byDay(recordAt().entries);
    expect(days.map((d) => d.when.date)).toEqual(["2027-03-02", "2027-03-01"]);
    expect(days.map((d) => d.entries.map((e) => e.kind))).toEqual([["news"], ["talk"]]);
  });
});

describe("a run that says more", () => {
  const newer = (id: string) => recordAt(NEWER.length, id, NEWER);

  it("goes by the argument it cites, not by likeness", () => {
    const turn = newer("ada").turns[1];
    expect(turnTitle(turn, ada, stances)).toBe("Ada let go of Repair");
    // Nia pushed toward letting go; Bo, who is cited too, did not.
    expect(turn.cause).toMatchObject({ people: ["nia"], overheard: true, heard: { agentId: "nia", text: START_OVER } });
  });

  it("does not say twice what somebody was just told", () => {
    const heard = "Mira. Without that help I’d close the kitchen.";
    expect(afterTheQuote("“Without that help I’d close the kitchen.” That was Mateo R. Went with my gut.", heard)).toBe("Went with my gut.");
    // Another quote, or nothing after it, stays as it was written.
    expect(afterTheQuote("“Lower taxes.” That was Jen. Fine.", heard)).toBe("“Lower taxes.” That was Jen. Fine.");
    expect(afterTheQuote("“Without that help I’d close the kitchen.” That was Mateo R.", heard)).toBe("“Without that help I’d close the kitchen.” That was Mateo R.");
  });

  it("keeps what somebody heard and was not moved by", () => {
    expect(newer("ada").held).toMatchObject({ when: { date: "2027-03-02" }, cause: { people: ["bo"], heard: { text: "The buckets are full. Fix it now." } } });
    expect(recordAt().held).toBeNull();
  });

  it("knows what brought people together, and the subject from the argument", () => {
    expect(newer("ada").entries.at(-1)).toMatchObject({ why: "Bo owed Nia an answer.", topic: "The library roof" });
    expect(recordAt().entries[0]).toMatchObject({ why: null, topic: "The library roof" });
  });

  it("gives somebody who cannot vote the last word of their own", () => {
    const record = newer("nia");
    expect(ballotWords(record, names.nia, true, stances)).toEqual({ title: "Nia could not vote", line: "Would have chosen Replace.", thought: null, said: NOT_MINE });
    // Back to the moment they said it, not to the end of the day.
    expect(NEWER[record.ballot!.at]).toMatchObject({ move: "outside" });
  });
});

describe("at the polls", () => {
  const voted = (words: string) => ballotWords({ ...recordAt(), ballot: { at: 1, when: recordAt().ballot!.when, option: "yes", words, cast: true } }, ada, true, stances)?.thought;

  it("repeats a reason only when it says something the title does not", () => {
    expect(voted("Went with yes — the case that held up.")).toBeNull();
    expect(voted("Repair, in the end. “Fix it now.”")).toBe("“Fix it now.”");
    expect(voted("Fell back on my first instinct: yes.")).toBe("Fell back on my first instinct: Repair.");
    expect(voted("I counted them one more time.")).toBe("I counted them one more time.");
  });
});

describe("where they are now", () => {
  it("is the last stop that has begun; before the first, last night's", () => {
    const routine = ADA.routine!;
    expect(stopAt(routine, 9, 0)).toBe(0);
    expect(stopAt(routine, 12, 30)).toBe(1);
    expect(stopAt(routine, 23, 0)).toBe(2);
    expect(stopAt(routine, 6, 0)).toBe(2);
  });
});

describe("what is coming", () => {
  const story = {
    days: [{ day: 1, date: "2027-03-01", at: 0, title: "" }, { day: 2, date: "2027-03-02", at: 10, title: "" }],
    steps: [
      { kind: "pass", from: 0, to: 4, ms: 0 },
      { kind: "talk", from: 4, to: 8, ms: 0, people: ["ada", "bo"], place: "Library" },
      { kind: "vote", from: 13, to: 14, ms: 0, agentId: "ada" },
    ],
  } as unknown as TownStory;

  it("says when and with whom, and never what", () => {
    expect(aheadFor(story, "ada", 0)).toEqual({ at: 4, date: "2027-03-01", people: ["bo"], place: "Library" });
    expect(aheadFor(story, "ada", 5)).toEqual({ at: 13, date: "2027-03-02", people: [], place: null });
    expect(aheadFor(story, "bo", 5)).toBeNull();
    expect(aheadFor(null, "ada", 0)).toBeNull();
  });
});
