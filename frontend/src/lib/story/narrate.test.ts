import { describe, expect, it } from "vitest";
import { REST, captionForCount, captionForDay, captionForNews, captionForTalk, captionForTurn, captionForVote, castOf, newTold, type TalkFacts, type TurnFacts } from "./narrate.ts";
import { CAPTION_MAX } from "./pace.ts";
import { clockPhrase, count, Count, longDate, placePhrase, shortTopic } from "./words.ts";

const cast = castOf({
  roster: [
    { id: "ana", name: "Ana Ruiz", town: "harbor" }, { id: "ben", name: "Benjamin \"Ben\" Okafor", town: "harbor" },
    { id: "eve", name: "Eve & Sam Oduya", town: "harbor" }, { id: "dan", name: "Dan Moss", town: "harbor" },
  ],
  options: [{ id: "pier", label: "the pier" }, { id: "park", label: "the park" }],
  undecidedId: "undecided",
  places: { "Boat House": "down at the boathouse" },
});

const talk = (n: number, more: Partial<TalkFacts> = {}): TalkFacts => ({
  id: `c${n}`, people: n % 2 ? ["ana", "ben"] : ["eve", "dan"], place: n % 3 ? "Public Library" : "Boat House", topic: "the ferry (weekends) — and who runs it",
  beat: ["morning", "midday", "evening"][n % 3], before: n % 6, asks: n % 4 === 0,
  stances: { ana: "pier", ben: n % 5 ? "undecided" : "park", eve: "undecided", dan: "park" }, ...more,
});
const turn = (n: number, more: Partial<TurnFacts> = {}): TurnFacts => ({
  id: `t${n}`, agentId: ["ana", "ben", "eve"][n % 3], was: n % 2 ? "undecided" : "pier", now: n % 2 ? "park" : "undecided", confidence: 40 + n, cites: true,
  by: n % 4 ? [{ agentId: "dan", place: "Public Library" }] : [], ...more,
});

/** Everything the narrator would say over a long day, and the templates used. */
function evening(): { captions: string[]; templates: string[] } {
  const told = newTold();
  const templates: string[] = [];
  told.used.push = (...ids: string[]) => { templates.push(...ids); return Array.prototype.push.apply(told.used, ids); };
  const captions: Array<string | undefined> = [];
  for (let n = 0; n < 60; n++) {
    captions.push(captionForTalk(talk(n), cast, told).setup);
    if (n % 3 === 0) { const t = captionForTurn(turn(n), cast, told); captions.push(t.setup, t.after); }
    if (n % 7 === 0) captions.push(captionForNews({ id: `n${n}`, town: "Harbor", beat: "midday" }, told).title);
  }
  return { captions: captions.filter((c): c is string => Boolean(c)), templates };
}

describe("the narrator", () => {
  it("fits every caption on two short lines, and never sounds like a machine", () => {
    for (const text of evening().captions) {
      expect(text.length).toBeLessThanOrEqual(CAPTION_MAX);
      expect(text).toMatch(/^[A-Z].*[.]$/);
      expect(text).not.toMatch(/undefined|null|_|\bround\b|\bphase\b|undecided voters?|—/);
    }
  });

  it("does not use a sentence twice in twelve captions", () => {
    const { templates } = evening();
    expect(templates.length).toBeGreaterThan(20);
    templates.forEach((id, i) => expect(templates.slice(Math.max(0, i - (REST - 1)), i), `${id} at ${i}`).not.toContain(id));
  });

  it("tells the same event the same way every time", () => {
    expect(evening()).toEqual(evening());
  });

  it("puts what two people have been through before where they are standing", () => {
    expect(captionForTalk(talk(1, { moved: { by: "ana", whom: "ben" } }), cast).setup).toBe("Ana had changed Ben’s mind once already.");
    expect(captionForTalk(talk(1, { changed: { who: "ben", was: "pier", now: "undecided" } }), cast).setup).toBe("Ben had let go of the pier since they last spoke.");
    expect(captionForTalk(talk(1, { before: 5, stances: undefined }), cast).setup).toBe("Ana and Ben had talked five times by now.");
  });

  it("counts a couple as two people", () => {
    const t = captionForTalk({ id: "x", people: ["eve", "dan"], place: "Boat House", topic: "rent", stances: { eve: "pier", dan: "park" } }, cast);
    expect(t.title).toBe("Eve, Sam and Dan on rent");
    expect(t.setup).toBe("Eve and Sam were for the pier. Dan was for the park.");
  });

  it("only hints at a change to come when the recording holds one", () => {
    expect(captionForTalk(talk(1), cast).after).toBeUndefined();
    expect(captionForTalk(talk(1, { turned: "ben" }), cast).after).toMatch(/Ben/);
  });

  it("always says that a mind changed, however much it has said about them", () => {
    const told = newTold();
    for (let n = 0; n < 4; n++) {
      const t = captionForTurn(turn(n, { agentId: "ana", id: `again${n}` }), cast, told);
      expect(t.after).toMatch(/Ana/);
    }
  });

  it("says where a change came from, and what became of it", () => {
    expect(captionForTurn(turn(1, { rippled: "dan" }), cast)).toMatchObject({ title: "Ben leaned toward the park", setup: "Dan had been here before. Now it was Ben’s turn." });
    expect(captionForTurn(turn(1, { past: ["park"] }), cast)).toMatchObject({ title: "Ben went back to the park", after: "Ben went back to the park." });
    expect(captionForTurn(turn(2, { by: [], news: false }), cast)).toMatchObject({ title: "Eve and Sam let go of the pier", setup: "Nobody had talked Eve and Sam into it." });
  });

  it("does not name a choice at the ballot box, or pretend somebody had one", () => {
    expect(captionForVote({ agentId: "ana", option: "pier", clock: "18:30", eligible: true }, cast).title).toBe("Ana voted at half past six.");
    expect(captionForVote({ agentId: "ana", option: null, reason: "left it blank", eligible: true }, cast).title).toBe("Ana left the ballot blank.");
    expect(captionForVote({ agentId: "ana", option: null, reason: "no ride", eligible: true }, cast).title).toBe("Ana did not make it to the polls.");
    expect(captionForVote({ agentId: "ben", option: "pier", eligible: false }, cast).title).toBe("Ben had no vote to cast.");
    expect(captionForCount({ clock: "21:00", town: "Harbor" }).title).toBe("At nine, Harbor counted.");
  });
});

describe("a new day", () => {
  const day = (more: object) => ({ day: 3, date: "2026-04-14", town: "Harbor", ...more });

  it("is its date, and the calendar's own name for it", () => {
    expect(captionForDay(day({ label: "Debate night" }))).toEqual({ title: "Tuesday, April 14", line: "Debate night." });
    expect(captionForDay({ day: 2, date: null, town: "Harbor" })).toEqual({ title: "Day two" });
    expect(captionForDay({ day: 1, date: null, only: true, town: "Harbor" })).toEqual({ title: "One day in Harbor" });
    expect(captionForDay({ day: 1, date: null, only: true, town: "Parsippany-Troy Hills" })).toEqual({ title: "One day in Parsippany" });
  });

  it("counts down at the end, and does not take a poll every morning", () => {
    expect(captionForDay(day({ left: 2 })).line).toBe("Two days to the vote.");
    expect(captionForDay(day({ left: 1 })).line).toBe("One day to the vote.");
    const told = newTold();
    expect(captionForDay(day({ left: 9, undecided: 5 }), told).line).toBe("Five in Harbor had not chosen.");
    expect(captionForDay(day({ left: 8, undecided: 4 }), told).line).toBeUndefined();
  });
});

describe("words", () => {
  it("says a place the way it is said", () => {
    expect(["Public Library", "Town Park", "Blackwell Street", "Main Street Bridge", "Lake Parsippany", "Hindu Temple", "Church", "La Finca Restaurant", "Route 9"].map(placePhrase)).toEqual([
      "at the library", "in Town Park", "on Blackwell Street", "on the Main Street Bridge", "by Lake Parsippany", "at the Hindu temple", "at church", "at La Finca Restaurant", "on Route 9",
    ]);
  });

  it("spells small numbers and hours", () => {
    expect([count(7), count(12), Count(12), Count(21)]).toEqual(["seven", "12", "Twelve", "Twenty-one"]);
    expect(["07:00", "12:00", "18:30", "20:10", ""].map(clockPhrase)).toEqual(["at seven in the morning", "at noon", "at half past six", "just after eight", null]);
    expect(longDate("2026-04-16")).toBe("Thursday, April 16");
    expect(longDate("soon")).toBeNull();
  });

  it("shortens a subject at a joint", () => {
    expect(shortTopic("healthcare costs (no employer insurance, ACA marketplace)")).toBe("healthcare costs");
    expect(shortTopic("kids whose families keep leaving town for cheaper places").length).toBeLessThanOrEqual(34);
    expect(shortTopic("Engine 2 locked out of the posted bridge — eleven extra minutes")).toMatch(/^Engine 2 locked out/);
  });
});
