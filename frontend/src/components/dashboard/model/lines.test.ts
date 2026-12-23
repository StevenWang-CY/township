import { describe, expect, it } from "vitest";
import { ACROSS, held, inOne, lastWords, marked, named, pieces, settled } from "./lines";

/** Ties made visible: ~ for a space that holds, + for a joint. */
const seen = (text: string) => text.replace(/\u00a0/g, "~").replace(/\u2060/g, "+");
/** The words as they came. */
const words = (text: string) => text.replace(/\u00a0/g, " ").replace(/\u2060/g, "");

describe("held", () => {
  it("never starts a line with a dash, a party or a number that belongs to the last one", () => {
    expect(seen(held("Congressional District — Analilia Mejia (D), or Alan B. Bond (I)?"))).toBe("Congressional District~— Analilia Mejia~(D), or Alan B.~Bond~(I)?");
    expect(seen(held("whether Rabbi Goldstein and Mr. Corbin agree"))).toBe("whether Rabbi~Goldstein and Mr.~Corbin agree");
    expect(seen(held("from St. Mary’s to La Finca Restaurant, for Roads & Bridge"))).toBe("from St.~Mary’s to La~Finca Restaurant, for Roads~&~Bridge");
    expect(seen(held("On April 16, 64 of the 84 residents voted"))).toBe("On April~16, 64~of~the~84 residents voted");
    expect(seen(held("a $400-800 monthly hit in NJ-11"))).toBe("a $400-+800 monthly hit in NJ-+11");
    expect(seen(held("6 for Greenway, 3 for Roads & Bridge, 4 undecided"))).toBe("6~for Greenway, 3~for Roads~&~Bridge, 4~undecided");
    expect(seen(held("Sixty-four of the 84 residents voted."))).toBe("Sixty-+four~of~the~84 residents voted.");
    expect(seen(held("The count: Mejia 46, Hathaway 17 and Bond 1."))).toBe("The count: Mejia~46, Hathaway~17 and Bond~1.");
  });

  it("leaves everything else to the page", () => {
    const plain = "It may rain on the reform-minded; so would I. The rest can wait.";
    expect(held(plain)).toBe(plain);
  });
});

describe("a name", () => {
  it("stays on one line, unless it is two people's and there is no room", () => {
    expect(seen(inOne("Tom Kowalski"))).toBe("Tom~Kowalski");
    expect(seen(inOne("Raj and Sunita"))).toBe("Raj~and~Sunita");
    expect(seen(inOne("Raj and Sunita Krishnamurthy"))).toBe("Raj~and~Sunita Krishnamurthy");
    expect(seen(named("Peggy asks whether Rabbi Goldstein is fooling himself.", ["Peggy", "Rabbi Goldstein"]))).toBe("Peggy asks whether Rabbi~Goldstein is fooling himself.");
  });
});

describe("the end of a passage", () => {
  it("is never one word, nor two very short ones", () => {
    expect(seen(settled("That’s not theory, that’s my mailbox next year.”"))).toBe("That’s not theory, that’s my mailbox next~year.”");
    expect(seen(settled("schools record still means something to me.”"))).toBe("schools record still means something~to~me.”");
    expect(seen(settled("showing it’s community-wide”"))).toBe("showing it’s~community-+wide”");
  });

  it("wants more company across a whole page than in a margin", () => {
    expect(seen(settled("from the one who said it to the one it moved."))).toBe("from the one who said it to the one it~moved.");
    expect(seen(settled("from the one who said it to the one it moved.", ACROSS))).toBe("from the one who said it to the~one~it~moved.");
  });

  it("is not tied into something too long to set", () => {
    expect(seen(settled("a guarantee of antidisestablishmentarianism”"))).toBe("a guarantee of antidisestablishmentarianism”");
    expect(lastWords("Let it be.")).toBe(0);
  });

  it("keeps every word, and the space after them", () => {
    const text = "They were for him at the time — all 17 of them. ";
    expect(words(settled(text))).toBe(text);
    expect(seen(settled(" at the library.", ACROSS))).toBe(" at~the~library.");
  });
});

describe("a headline in a sentence", () => {
  it("ends on one mark, whatever it came with", () => {
    expect(marked("The river is up again", ".")).toBe("The river is up again.");
    expect(marked("The diner is closing.", ".")).toBe("The diner is closing.");
    expect(marked("The diner is closing.", ",")).toBe("The diner is closing,");
    expect(marked("Can the town afford it?", ".")).toBe("Can the town afford it?");
    expect(marked("The diner is closing.", "")).toBe("The diner is closing.");
  });
});

describe("pieces", () => {
  it("sets a count with what it counts, and the mark that follows", () => {
    const line = pieces(["On April 16, ", "64", " of the 84 residents voted: ", "46 for ", { answer: "mejia" }, " and ", "one for ", { answer: "bond" }, ".", " The other 20 did not."]);
    expect(line.map((p) => (typeof p === "string" ? seen(p) : p))).toEqual([
      "On April~16, 64~of~the~84 residents voted: ",
      { answer: "mejia", count: "46\u00a0for ", mark: undefined }, " ", { answer: "bond", count: "and\u00a0one\u00a0for ", mark: "." }, " The other~20~did~not.",
    ]);
  });

  it("leaves a sentence without a count as it is", () => {
    expect(pieces([{ who: "tom" }, " ", "leaned toward ", { answer: "mejia" }, "."])).toEqual([{ who: "tom" }, " leaned toward ", { answer: "mejia" }, "."]);
  });
});
