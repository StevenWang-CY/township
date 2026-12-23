import { describe, expect, it } from "vitest";
import type { Cause } from "../../../lib/attribution";
import type { MindChange } from "../../../lib/selectors";
import { asHeadline, changeLine, changeNote, quoteFrom, standingLine, type Lexicon, type Part, type Standing } from "./prose";
import { quoted } from "../../../lib/story/cut";
import { tongueOf } from "../../../lib/story/words";

const NAMES: Record<string, string> = { tom: "Tom Kowalski", ana: "Ana Gómez" };
const OPTIONS: Record<string, string> = { mejia: "Mejia", hathaway: "Hathaway", bond: "Bond", undecided: "Undecided" };
const lex: Lexicon = { undecidedId: "undecided", name: (id) => NAMES[id], option: (id) => OPTIONS[id], issue: (id) => (id === "taxes" ? "property taxes" : id) };

/** The sentence as it is read. */
const read = (parts: readonly Part[]) => parts.map((p) =>
  typeof p === "string" ? p : "who" in p ? NAMES[p.who] : "answer" in p ? (p.answer === "undecided" ? "undecided" : OPTIONS[p.answer]) : `“${p.headline}${p.stop ? "." : ""}”`).join("");

const cause = (over: Partial<Cause> = {}): Cause =>
  ({ kind: "talk", agentId: "ana", talkId: "c1", headline: null, newsId: null, note: "She showed me the bill.", argued: null, weight: 0.6, way: "with", ...over });
const change = (over: Partial<MindChange> = {}): MindChange => ({
  id: 1, agentId: "tom", town: "dover", round: 1, day: 1, from: "undecided", to: "hathaway", again: false, was: 20, sure: 70,
  causes: [cause()], place: "Public Library", said: null, unless: null, derived: false, ...over,
});

describe("standingLine", () => {
  const facts: Standing = {
    counts: { mejia: 29, hathaway: 22, bond: 1, undecided: 32 }, optionIds: ["mejia", "hathaway", "bond"], undecidedId: "undecided",
    total: 84, when: "On day three", over: false, ballots: null,
  };

  it("says where everybody stands, the undecided too", () => {
    expect(read(standingLine(facts))).toBe("On day three, 29 of the 84 residents favor Mejia, 22 favor Hathaway, one favors Bond and 32 have not decided.");
  });

  it("does not mention an answer nobody holds", () => {
    expect(read(standingLine({ ...facts, counts: { mejia: 80, undecided: 4 } }))).toBe("On day three, 80 of the 84 residents favor Mejia and four have not decided.");
    expect(read(standingLine({ ...facts, counts: { undecided: 84 } }))).toBe("On day three, none of the 84 residents have decided.");
  });

  it("looks back on a run that is over", () => {
    expect(read(standingLine({ ...facts, when: "By the end", over: true }))).toBe("By the end, 29 of the 84 residents favored Mejia, 22 favored Hathaway, one favored Bond and 32 had not decided.");
    expect(read(standingLine({ ...facts, when: "By the end", over: true, counts: { undecided: 84 } }))).toBe("By the end, none of the 84 residents had decided.");
  });

  it("speaks of the vote once everybody has had theirs", () => {
    const ballots = { day: "On April 16", voters: 84, cast: { mejia: 46, hathaway: 17, bond: 1 }, stayed: 20 };
    expect(read(standingLine({ ...facts, ballots }))).toBe("On April 16, 64 of the 84 residents voted: 46 for Mejia, 17 for Hathaway and one for Bond. The other 20 did not.");
    expect(read(standingLine({ ...facts, ballots: { ...ballots, voters: 81, stayed: 17 } }))).toMatch(/^On April 16, 64 of the 81 residents who can vote turned out: /);
    expect(read(standingLine({ ...facts, ballots: { ...ballots, cast: {}, stayed: 84 } }))).toBe("On April 16, none of the 84 residents voted.");
  });
});

describe("changeLine", () => {
  it("names who, from what to what, and because of whom", () => {
    expect(read(changeLine(change(), lex))).toBe("Tom Kowalski decided on Hathaway after talking with Ana Gómez at the library.");
    expect(read(changeLine(change({ sure: 40 }), lex))).toBe("Tom Kowalski leaned toward Hathaway after talking with Ana Gómez at the library.");
    expect(read(changeLine(change({ from: "mejia" }), lex))).toMatch(/^Tom Kowalski left Mejia for Hathaway after/);
    expect(read(changeLine(change({ again: true }), lex))).toMatch(/^Tom Kowalski went back to Hathaway/);
    expect(read(changeLine(change({ from: "mejia", to: "undecided" }), lex))).toMatch(/^Tom Kowalski let go of Mejia/);
  });

  it("ends inside the quotation marks when it ends on a headline", () => {
    const news = change({ place: null, causes: [cause({ kind: "news", agentId: null, headline: "Early Voting Opens" })] });
    expect(read(changeLine(news, lex))).toBe("Tom Kowalski decided on Hathaway after reading “Early Voting Opens.”");
  });

  it("puts the engine's shorthand into words when the talk itself is gone", () => {
    const argued = { option: "hathaway", issue: "taxes" };
    expect(read(changeLine(change({ place: null, causes: [cause({ argued })] }), lex))).toBe("Tom Kowalski decided on Hathaway after talking with Ana Gómez about property taxes.");
    expect(read(changeLine(change({ place: null, causes: [cause({ argued: { ...argued, issue: null } })] }), lex))).toBe("Tom Kowalski decided on Hathaway after Ana Gómez made the case.");
    expect(read(changeLine(change({ place: null, from: "mejia", to: "undecided", causes: [cause({ argued })] }), lex))).toBe("Tom Kowalski let go of Mejia after Ana Gómez made the case for Hathaway.");
  });

  it("speaks of a night in town, and of what a visitor said had happened", () => {
    const event = (over: Partial<Cause>) => read(changeLine(change({ place: null, causes: [cause({ kind: "event", agentId: null, ...over })] }), lex));
    expect(event({ note: "Town hall at the village hall" })).toBe("Tom Kowalski decided on Hathaway after the town hall at the village hall.");
    expect(event({ note: "The bridge closes", headline: "The bridge closes" })).toBe("Tom Kowalski decided on Hathaway after hearing “The bridge closes.”");
  });

  it("names nobody when the record credits nobody", () => {
    expect(read(changeLine(change({ causes: [cause({ way: "against" })] }), lex))).toBe("Tom Kowalski decided on Hathaway.");
    expect(read(changeLine(change({ derived: true }), lex))).toBe("Tom Kowalski decided on Hathaway.");
  });

  it("drops the name under a heading that has it", () => {
    expect(read(changeNote(change(), lex))).toBe("Decided on Hathaway after talking with Ana Gómez at the library.");
  });
});

describe("quoteFrom", () => {
  it("stops where a sentence stops", () => {
    const long = "I read the bill twice. ".repeat(20);
    const quote = quoteFrom(long) as string;
    expect(quote.length).toBeLessThanOrEqual(300);
    expect(quote.endsWith("twice.")).toBe(true);
  });

  it("quotes people, not the machinery or its shorthand", () => {
    expect(quoteFrom("Still undecided.")).toBeNull();
    // Never across words that were left out of the recording.
    expect(quoteFrom("[…] Carlos and I did the math. It came to $1,400. […] So that was that.")).toBe("Carlos and I did the math. It came to $1,400.");
    expect(quoteFrom("[…]")).toBeNull();
    expect(quoteFrom("Greg Hill made the case for hathaway on taxes")).toBeNull();
    expect(quoteFrom("This round changed nothing. My sister lost her plan.")).toBe("My sister lost her plan.");
    expect(quoteFrom(null)).toBeNull();
  });
});

describe("typography", () => {
  it("sets quotes inside quotes, and a dash for two hyphens", () => {
    expect(quoted('He said "wait" -- so I waited.')).toBe("“He said ‘wait’ — so I waited.”");
  });
  it("keeps NJ-11 in one piece", () => {
    expect(asHeadline("A Televised NJ-11 Debate")).toBe("A Televised NJ-\u206011 Debate");
  });
  it("knows Spanish when it hears it", () => {
    expect(tongueOf("No pude votar, pero sentí que gané algo con los demás, por una vez.")).toBe("es");
    expect(tongueOf("Mira, honestly this one goes in one ear and out the other for me.")).toBeUndefined();
  });
});
