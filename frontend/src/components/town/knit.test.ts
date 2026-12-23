import { describe, expect, it } from "vitest";
import { heading, hung, knit, label, passage, whole } from "./knit";

/** Spaces that hold, made visible. */
const seen = (text: string) => text.replace(/\u00a0/g, "~");

describe("knit", () => {
  it.each([
    ["Dana started out favoring Roads & Bridge", "Roads~&~Bridge"],
    ["Owner, Saffron & Silk Boutique", "Saffron~&~Silk"],
    ["up to $2 million for the trail", "$2~million"],
    ["posted at 8 tons since May", "8~tons"],
    ["the bridge on Main Street, again", "Main~Street"],
    ["Peggy asked Rabbi Goldstein something", "Rabbi~Goldstein"],
    ["Daily mass at St. Mary’s", "St.~Mary’s"],
    ["Owner, La Finca Restaurant", "Owner, La~Finca"],
    ["Captain, Volunteer Fire Company No. 2", "No.~2"],
    // The ledger's own: a dash ends a line, and a date is one thing.
    ["Med-surg shift — nights, until April 16", "shift~— "],
    ["Med-surg shift — nights, until April 16", "April~16"],
  ])("%s", (text, together) => { expect(seen(knit(text))).toContain(together); });

  it("does not leave the end of a word to the next line", () => {
    expect(knit("a flat mandate with no phase-in for well-known firms").replace(/\u2060/g, "+")).toBe("a flat mandate with no phase-+in for well-known firms");
  });

  it("changes nothing but spaces, and leaves the rest of them alone", () => {
    const plain = "The rabbi asked for a dollar, and so did a ton of people.";
    expect(knit(plain)).toBe(plain);
  });
});

describe("a heading", () => {
  it("leaves no small word at the end of a line", () => {
    expect(seen(heading("Gordon had asked her the sharpest question"))).toBe("Gordon had asked her the~sharpest question");
    expect(seen(heading("Pawan did not stay home and eat his own butter chicken."))).toBe("Pawan did not stay home and~eat his own butter chicken.");
  });
});

describe("a passage", () => {
  it("keeps its last words together", () => {
    const [last] = seen(passage("Kanti waited eleven years for this country and still cannot vote in it.")).split(" ").reverse();
    expect(last.length).toBeGreaterThan("in it.".length);
  });
});

describe("a label", () => {
  it("does not break at a hyphen", () => {
    expect(label("Stay-at-home mom").replace(/\u2060/g, "+")).toBe("Stay-+at-+home mom");
  });
});

describe("a name", () => {
  it("stays on one line, and a couple's parts after the \"and\"", () => {
    expect(seen(whole("Peggy O’Brien"))).toBe("Peggy~O’Brien");
    expect(seen(whole("Carmen and Alejandro Vargas"))).toBe("Carmen~and Alejandro~Vargas");
  });
});

describe("a quotation", () => {
  it("hangs its first mark, and nothing else does", () => {
    expect(hung("“So I’m relieved.”")).toBe(" hung");
    expect(hung("What “security” meant to Miguel")).toBe("");
  });
});
