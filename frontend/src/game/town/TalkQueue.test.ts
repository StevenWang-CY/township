import { describe, expect, it } from "vitest";
import { TalkQueue } from "./TalkQueue.ts";

describe("talks that wait their turn", () => {
  it("keep what was said in them, and how they ended", () => {
    const q = new TalkQueue<{ id: string }, string>();
    q.hold({ id: "b" });
    expect(q.line("b", "Morning.")).toBe(true);
    expect(q.line("a", "Not mine.")).toBe(false);
    expect(q.line(undefined, "Nobody’s.")).toBe(false);
    expect(q.end("b", "They agreed.")).toBe(true);
    expect(q.end("a")).toBe(false);
    expect(q.next()).toEqual({ talk: { id: "b" }, lines: ["Morning."], ended: true, outcome: "They agreed." });
    expect(q.next()).toBeUndefined();
  });

  it("do not pile up: the oldest gives way", () => {
    const q = new TalkQueue<{ id: string }, string>(2);
    for (const id of ["a", "b", "c"]) q.hold({ id });
    expect(q.next()?.talk.id).toBe("b");
    q.clear();
    expect(q.next()).toBeUndefined();
  });
});
