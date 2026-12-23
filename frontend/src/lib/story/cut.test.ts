import { describe, expect, it } from "vitest";
import { asProse, bridges, cutLine, finish, isVerbatim, paginate, plain, sentences, typeset } from "./cut.ts";
import { PAGE_MAX } from "./pace.ts";

const TOM = "Sofia, hey. Let me be straight with you, since you asked. I did thirty years at Picatinny and I have two more until Medicare. " +
  "COBRA runs out before that, and nobody at that debate said a word about the gap. Anyway, three rounds ago I told Carlos the same thing.";

describe("setting speech in type", () => {
  it("curls quotes the way a printer would, whatever they lean on", () => {
    expect(typeset("\"Sit down,\" she said. 'Cause it's '85, and the kids' room... is cold.")).toBe("“Sit down,” she said. ’Cause it’s ’85, and the kids’ room… is cold.");
  });

  it("sets two hyphens as a dash, and still knows the words when it meets them again", () => {
    const raw = "The thing is -- and Sunita agrees -- we were lucky.";
    expect(typeset(raw)).toBe("The thing is — and Sunita agrees — we were lucky.");
    expect(isVerbatim("The thing is —", raw)).toBe(true);
    expect(isVerbatim("we were not lucky", raw)).toBe(false);
    expect(typeset("Eleven years - eleven years! A twenty-five-dollar wage.")).toBe("Eleven years — eleven years! A twenty-five-dollar wage.");
    expect(isVerbatim("Eleven years — eleven years", "Eleven years - eleven years!")).toBe(true);
  });

  it("acts out a stage direction instead of reading it aloud", () => {
    expect(plain("*(shakes head)* I don't know, mija. *still* I'll go.")).toEqual({ text: "I don’t know, mija. still I’ll go.", gesture: "shake_head", clipped: false });
    expect(plain("*wipes hands on his apron* Sit, sit.")).toMatchObject({ text: "Sit, sit." });
  });

  it("reads out what stands in for a name", () => {
    expect(plain("[laughing] You're at [the nursing home] all day.")).toMatchObject({ text: "You’re at [the nursing home] all day.", gesture: "laugh" });
  });

  it("drops the subject line of an older recording's news reaction", () => {
    expect(plain("Re: Early Voting Opens — That's a countdown I can hear.").text).toBe("That’s a countdown I can hear.");
  });
});

describe("sentences", () => {
  const split = (t: string) => sentences(t).map((s) => t.slice(s.from, s.to));

  it("does not stop at a title, an initial or a quoted question", () => {
    expect(split("Mr. Alvarez came by St. Mary’s at 7 p.m. on Friday. He asked “who pays?” and left.")).toEqual([
      "Mr. Alvarez came by St. Mary’s at 7 p.m. on Friday.", "He asked “who pays?” and left.",
    ]);
  });

  it("knows an unfinished one", () => {
    expect(sentences("One. And then").map((s) => s.ends)).toEqual([true, false]);
  });

  it("stops where words were left out of the recording", () => {
    expect(split("I heard it. […] That settled it.")).toEqual(["I heard it.", "[…]", "That settled it."]);
    expect(split("[…] and that settled it.")).toEqual(["[…] and that settled it."]);
  });
});

describe("words that were left out of the recording", () => {
  const raw = "He told me the deck was safe, […] and I counted eleven loose boards. The rest is talk. […] So I went home.";

  it("are a gap no sentence may be put together across", () => {
    expect(bridges(["He told me the deck was safe,", "and I counted eleven loose boards."], raw)).toBe(true);
    // Skipping to another sentence is only skipping.
    expect(bridges(["and I counted eleven loose boards.", "The rest is talk.", "So I went home."], raw)).toBe(false);
    expect(bridges(["He told me the deck was safe,", "The rest is talk."], raw)).toBe(false);
  });

  it("can be owned up to at the head of a page", () => {
    const page = "… and I counted eleven loose boards.";
    expect(isVerbatim(page, raw)).toBe(true);
    expect(asProse(["He told me the deck was safe", page], raw)).toBe("He told me the deck was safe… and I counted eleven loose boards.");
  });
});

describe("cutting a line", () => {
  it("never quotes across words that were left out", () => {
    const said = "The pool shuts in June. […] My kids learned to swim there. […] and nobody asked us.";
    for (const max of [30, 60, 90, 160]) {
      const pages = cutLine(said, { max })?.pages.join(" ") ?? "";
      expect(pages).not.toContain("[");
      expect(said).toContain(pages);
    }
    expect(cutLine("[…]")).toBeNull();
  });

  it("quotes whole sentences, word for word, on pages that fit", () => {
    const cut = cutLine(TOM);
    expect(cut?.trimmed).toBe(true);
    for (const page of cut?.pages ?? []) {
      expect(isVerbatim(page, TOM)).toBe(true);
      expect(page.length).toBeLessThanOrEqual(PAGE_MAX);
    }
    expect(cut?.pages.join(" ")).toMatch(/^[A-Z].*[.!?]$/);
  });

  it("prefers what the listener says stayed with them", () => {
    expect(cutLine(TOM, { note: "Tom's COBRA runs out before Medicare" })?.pages.join(" ")).toContain("COBRA runs out before that");
    expect(cutLine(TOM, { note: "Tom gave thirty years to Picatinny" })?.pages.join(" ")).toContain("thirty years at Picatinny");
  });

  it("never quotes talk of rounds and phases", () => {
    for (const note of ["", "Tom told Carlos the same thing three rounds ago"]) expect(cutLine(TOM, { note })?.pages.join(" ")).not.toMatch(/round/);
    expect(cutLine("We covered that in the opinion phase.")).toBeNull();
    // A round of drinks is only a round of drinks.
    expect(cutLine("Next round of coffee is on me, Tom.")?.pages).toEqual(["Next round of coffee is on me, Tom."]);
  });

  it("does not quote half a sentence when the recording broke off", () => {
    const clipped = `${"I walked that bridge for thirty-five years with a mailbag on my shoulder. ".repeat(3)}And the thing nobody ever tells you about it is that when the wind comes up the ri...`;
    const said = cutLine(clipped)?.pages.join(" ") ?? "";
    expect(said).not.toBe("");
    expect(said).not.toContain("nobody ever tells you");
  });

  it("keeps a short line whole", () => {
    expect(cutLine("Pepperoni, hon, always pepperoni.")).toMatchObject({ pages: ["Pepperoni, hon, always pepperoni."], trimmed: false });
  });
});

describe("pages", () => {
  it("turn where a voice would pause, and lose nothing but a space", () => {
    const text = "Rajan has washed my dishes for twelve years, never late, never complains, and I know his papers are not right.";
    const pages = paginate(text);
    expect(pages).toEqual(["Rajan has washed my dishes for twelve years, never late,", "never complains, and I know his papers are not right."]);
    expect(pages.join(" ")).toBe(text);
  });

  it("manage a word longer than a page", () => {
    expect(paginate("a".repeat(200)).join("")).toBe("a".repeat(200));
  });
});

describe("where a cut begins and ends", () => {
  const raw = "Honestly, I still worry about the rent, and the landlord knows it. Did he even knock, the second time? No, he didn't. So no -- I'm not fine -- but I'm still here.";

  it("is set like the start and the end of a sentence, without touching a word", () => {
    expect(finish(["I still worry about the rent,"], raw)).toEqual(["I still worry about the rent."]);
    expect(finish(["the landlord knows it"], raw)).toEqual(["The landlord knows it."]);
    expect(finish(["So no — I’m not fine —"], raw)).toEqual(["So no — I’m not fine."]);
    for (const page of finish(["the landlord knows it", "I’m still here"], raw)) expect(isVerbatim(page, raw)).toBe(true);
  });

  it("uses the mark the speaker used", () => {
    expect(finish(["Did he even knock, the second time"], raw)).toEqual(["Did he even knock, the second time?"]);
  });

  it("puts the stop inside whatever was being quoted", () => {
    const said = "It makes a family think \"we can build a life here,\" not just visit.";
    expect(finish(["It makes a family think “we can build a life here,”"], said)).toEqual(["It makes a family think “we can build a life here.”"]);
    expect(isVerbatim("It makes a family think “we can build a life here.”", said)).toBe(true);
  });

  it("leaves alone a sentence that runs over the page", () => {
    const pages = ["Honestly, I still worry about the rent,", "and the landlord knows it."];
    expect(finish(pages, raw)).toEqual(pages);
  });

  it("closes the sentence before a page that starts another one", () => {
    expect(finish(["Honestly, I still worry about the rent,", "No, he didn’t."], raw)).toEqual(["Honestly, I still worry about the rent.", "No, he didn’t."]);
  });

  it("does not take a new word for an old one", () => {
    expect(isVerbatim("The landlord knows that.", raw)).toBe(false);
    expect(isVerbatim("THE LANDLORD KNOWS IT!", raw)).toBe(true);
  });
});

describe("a cut set as prose", () => {
  const raw = "Honestly, I still worry about the rent. My landlord raised it twice, and the second time he didn't even knock. So no, I'm not fine.";

  it("reads straight on where nothing is missing", () => {
    expect(asProse(["Honestly, I still worry about the rent.", "My landlord raised it twice,"], raw)).toBe("Honestly, I still worry about the rent. My landlord raised it twice,");
  });

  it("closes over a dropped sentence, and owns up to a dropped half", () => {
    expect(asProse(["Honestly, I still worry about the rent.", "So no, I’m not fine."], raw)).toBe("Honestly, I still worry about the rent. So no, I’m not fine.");
    expect(asProse(["My landlord raised it twice,", "he didn’t even knock."], raw)).toBe("My landlord raised it twice… he didn’t even knock.");
  });
});
