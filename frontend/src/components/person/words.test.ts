import { describe, expect, it } from "vitest";
import { tieWords } from "./ties";
import { concern, finished, hourWords, isJotting, isShorthand, momentWords, opening, plainNote, sentences, stanceWords, times, tradeWords, workWords, remains } from "./words";
import { quoted } from "../../lib/story/cut";
import { tongueOf } from "../../lib/story/words";

const lex = { optionIds: ["mejia", "roads"], optionLabel: (id: string) => ({ mejia: "Mejia", roads: "Roads & Bridge" })[id] ?? id };

describe("speech", () => {
  it("sets a quotation inside a quotation", () => {
    expect(quoted(`They call it "abolish ICE".`)).toBe("“They call it ‘abolish ICE’.”");
  });
});

describe("sentences", () => {
  it("keeps initials, abbreviations and trailing thoughts together", () => {
    expect(sentences("Mr. DeLuca met Alan B. Bond at 5 p.m. on Tuesday. Then he left.")).toEqual([
      "Mr. DeLuca met Alan B. Bond at 5 p.m. on Tuesday.", "Then he left.",
    ]);
    expect(sentences("Pues... quién sabe. Ya veremos.")).toEqual(["Pues… quién sabe.", "Ya veremos."]);
    expect(sentences(`"You *paid into* this?" I said.`)).toEqual(["“You *paid into* this?”", "I said."]);
  });

  it("knows Spanish from English with Spanish in it", () => {
    expect(tongueOf("No como el hijo de Ernesto, que dejó de hablar en la escuela por lo que pasó con su papá.")).toBe("es");
    expect(tongueOf("Mira, that is more than what I live on for a whole month, tú me entiendes?")).toBeUndefined();
  });

  it("opens with enough to mean something", () => {
    expect(opening("Huh. I picked a winner. Linda would’ve called the paper.")).toBe("Huh. I picked a winner. Linda would’ve called the paper.");
    const long = "Huh. Well, isn’t that something, I did not expect it. ";
    expect(opening(long + "It went on and on. ".repeat(12).trim())).toBe(long.trim());
  });

  it("does not open across words that were left out", () => {
    expect(opening("[…] That settled it for me.")).toBe("That settled it for me.");
    expect(opening("I heard it at the deli. […] That settled it for me.")).toBe("I heard it at the deli.");
    expect(remains("[…]")).toBeNull();
    expect(remains(" […] Still here. ")).toBe("[…] Still here.");
  });

  it("never ends a quote mid-thought", () => {
    const sliced = `Yeah, I heard about that guy from the laundromat. Eleven days is a long time not to know if your husband is dead or alive, and I tell you what, that is not rig`;
    expect(sliced.length).toBeGreaterThanOrEqual(140);
    expect(finished(sliced)).toEqual({ text: "Yeah, I heard about that guy from the laundromat.", cut: true });
    expect(finished("a ".repeat(74) + "wor").text.endsWith("…")).toBe(true);
    // Whole lines that merely lack a full stop are left whole.
    expect(finished("Only if she means it")).toEqual({ text: "Only if she means it.", cut: false });
    expect(finished(`It guts us.</reasoning>\n<parameter name="magnitude">major`).text).toBe("It guts us.");
  });
});

describe("the engine's own notes", () => {
  it("gives ids their names back", () => {
    const note = "Linda Morrison made the case for mejia on cost-of-living";
    expect(plainNote(note, lex)).toBe("Linda Morrison made the case for Mejia.");
    expect(plainNote(note, { ...lex, issueLabel: () => "cost of living and wages" }, "Linda")).toBe("Linda talked about cost of living and wages, and made the case for Mejia.");
    expect(plainNote("Went with roads — the case that held up.", lex)).toBe("Went with Roads & Bridge — the case that held up.");
  });

  it("leaves a resident's own words alone, even when they use the same word", () => {
    const own = "Fix the roads first, then talk to me about mejia";
    expect(plainNote(own, lex)).toBe(own);
    expect(isShorthand(own)).toBe(false);
  });

  it("knows shorthand when it sees it", () => {
    for (const s of ["Leaning Mejia.", "Starting out undecided.", "Still undecided after this week.", "Initial impression"]) {
      expect(isShorthand(s)).toBe(true);
    }
  });

  it("knows the engine's jottings from somebody's own words", () => {
    for (const s of [
      "Chris and I keep landing on grocery prices.",
      "Carlos makes a decent case on healthcare costs (no employer insurance, ACA marketplace).",
      "Nothing new from Gordon, but the unfunded pension liability and the comptroller's assumptions came up again.",
    ]) expect(isJotting(s)).toBe(true);
    expect(isJotting("Rocco's hard receipts are the civilian-side proof of the same bridge math.")).toBe(false);
  });
});

describe("phrases", () => {
  it("says where someone stands", () => {
    expect(stanceWords("undecided", "Undecided")).toBe("Undecided");
    expect(stanceWords("leaning", "Mejia")).toBe("Leaning toward Mejia");
    expect(stanceWords("certain", "Roads & Bridge")).toBe("Settled on Roads & Bridge");
  });

  it("says when, by day where there are days and by the clock where there are none", () => {
    const dated = { day: 4, date: "2026-03-30", beat: "evening", hour: 18, minute: 30 };
    expect(momentWords(dated)).toBe("March 30, evening");
    expect(momentWords({ ...dated, date: "2026-04-16", beat: "early" })).toBe("April 16, early morning");
    expect(hourWords({ day: null, date: null, beat: null, hour: 13, minute: 5 })).toBe("1:05 PM");
    expect(momentWords({ day: null, date: null, beat: null, hour: null, minute: null })).toBeNull();
  });

  it("sets a concern's reason apart", () => {
    expect(concern("healthcare costs (no employer insurance, ACA marketplace)")).toEqual({ what: "Healthcare costs", why: "No employer insurance, ACA marketplace" });
    expect(concern("son's college affordability")).toEqual({ what: "Son’s college affordability", why: null });
  });

  it("reads a persona's work as a sentence would", () => {
    expect(workWords("Retired (formerly machinist at Picatinny Arsenal contractor)")).toBe("Retired, formerly machinist at Picatinny Arsenal contractor");
    expect(workWords("Senior software engineer (Raj), part-time accountant (Sunita)")).toBe("Senior software engineer (Raj), part-time accountant (Sunita)");
  });

  it("gives a trade in as few words as it takes", () => {
    expect(tradeWords("Retired U.S. Army colonel (30 years active duty)")).toBe("Retired U.S. Army colonel");
    expect(tradeWords("Retired (formerly machinist at Picatinny Arsenal contractor)")).toBe("Retired machinist");
    expect(tradeWords("Finance director at a Manhattan investment firm")).toBe("Finance director");
    expect(tradeWords("Part-time library assistant, County College of Morris student")).toBe("Part-time library assistant");
    expect(tradeWords("Owner, Mancini Landscaping (15 employees)")).toBe("Owner, Mancini Landscaping");
    expect(tradeWords("Stay-at-home mom, former marketing manager")).toBe("Stay-at-home mom");
    expect(tradeWords("Nonprofit director (Sarah), Tech manager (David)")).toBe("Nonprofit director and tech manager");
    expect(tradeWords("Nurse at Mountainside Hospital (Carmen), restaurant manager on Bloomfield Ave (Alejandro)")).toBe("Nurse and restaurant manager");
    expect(tradeWords("Cantor, Elm Street Temple (Reform)")).toBe("Cantor, Elm Street Temple");
    expect(tradeWords("Rabbi of a Reform congregation")).toBe("Rabbi");
    expect(tradeWords("Retired Town Clerk of Millbrook (1988–2022); volunteer, town hall records vault")).toBe("Retired Town Clerk");
  });

  it("names ties the way people do", () => {
    expect(tieWords("old friend")).toBe("an old friend");
    expect(tieWords("pew-mate")).toBe("a pew-mate");
    expect(tieWords("surrogate-granddaughter")).toBe("a surrogate granddaughter");
    expect(times(1)).toBe("once");
    expect(times(23)).toBe("23 times");
  });
});
