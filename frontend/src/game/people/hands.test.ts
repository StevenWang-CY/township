import { describe, expect, it } from "vitest";
import { HANDS, gesticulate, handsAt } from "./hands";
import { POSES } from "./poses";
import { SPEAKING_CPS, SpeechBoard, readingTime } from "./speech";

const shapes = (line: string, who = "ana") => gesticulate(line, who).map((p) => p.hands);

describe("hands", () => {
  it("say what the words say", () => {
    expect(shapes("I can’t vote in it yet.")).toEqual(["cut"]);
    expect(shapes("What would you do?")).toEqual(["palms"]);
    expect(shapes("It was eight hundred dollars.")).toEqual(["open"]);
    expect(shapes("That was my father’s shop.")).toEqual(["chest"]);
    expect(shapes("All of us go to the same church.")).toEqual(["both"]);
  });

  it("change with the phrase, and never do the same thing twice running", () => {
    const line = "Mr. Kowalski, hey — sorry, but you’re on Medicare now, right, from Picatinny? I mean, my mother asked me, and I didn’t know what to tell her.";
    const phrases = gesticulate(line, "sofia-ramirez");
    expect(phrases.length).toBeGreaterThan(3);
    expect(phrases[0].at).toBe(0);
    for (let i = 1; i < phrases.length; i++) {
      expect(phrases[i].at).toBeGreaterThan(phrases[i - 1].at);
      expect(phrases[i].hands).not.toBe(phrases[i - 1].hands);
      // Time enough to be seen.
      expect((phrases[i].at - phrases[i - 1].at) * line.length).toBeGreaterThanOrEqual(8);
    }
  });

  it("belong to whoever is speaking, the same way every time", () => {
    const line = "The bridge by the mill has been closed since spring, and the shops are quiet.";
    expect(gesticulate(line, "ana")).toEqual(gesticulate(line, "ana"));
    const ways = new Set(["ana", "ben", "cy", "dee", "eli", "fay"].map((who) => shapes(line, who).join()));
    expect(ways.size).toBeGreaterThan(1);
  });

  it("know where they are in a line, and survive a silent one", () => {
    const phrases = [{ at: 0, hands: "open" }, { at: 0.5, hands: "chest" }] as const;
    expect(handsAt(phrases, 0.2)).toBe("open");
    expect(handsAt(phrases, 0.5)).toBe("chest");
    expect(handsAt([], 0.5)).toBe("rest");
    expect(gesticulate("", "ana")).toEqual([]);
    expect(gesticulate("…", "ana").every((p) => HANDS.includes(p.hands))).toBe(true);
  });

  it("have two frames painted for every shape", () => {
    expect(POSES.talk).toHaveLength(HANDS.length * 2);
  });
});

describe("saying a line", () => {
  it("takes most of the time it is up, so that nobody stands frozen while it is read", () => {
    const board = new SpeechBoard();
    for (const line of ["Mr. Kowalski, hey — sorry,", "but you’re on Medicare now, right, from Picatinny?", "Hansaben would have wanted to put that on the temple noticeboard, I tell you."]) {
      const cue = board.say("sofia", [line], 0)!;
      const hold = readingTime(line);
      let said = 0;
      while (SpeechBoard.progress(cue, said).spoken < 1) said += 20;
      expect(said).toBeGreaterThan(hold * 0.5);
      expect(said).toBeLessThan(hold * 0.85);
      expect(said).toBeCloseTo(Math.min(hold * 0.8, (line.length / SPEAKING_CPS) * 1000), -2);
    }
  });
});
