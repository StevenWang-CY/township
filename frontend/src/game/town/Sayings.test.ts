import { describe, expect, it } from "vitest";
import { Sayings, type Saying } from "./Sayings";

function narrator() {
  const log: Array<string | null> = [];
  const s = new Sayings((x: Saying | null) => log.push(x?.text ?? null));
  const run = (ms: number) => { for (let t = 0; t < ms; t += 50) s.update(50); };
  const say = (text: string, ms = 1000, still?: () => boolean) => s.say({ kind: "narration", text }, { ms, while: still });
  return { s, log, run, say };
}

describe("the narrator of a live town", () => {
  it("says one thing at a time, in order, with a breath between", () => {
    const { log, run, say } = narrator();
    say("one");
    say("two");
    run(900);
    expect(log).toEqual(["one"]);
    run(200);
    expect(log).toEqual(["one", null]);
    run(500);
    expect(log).toEqual(["one", null, "two"]);
  });

  it("does not say what has stopped being true, and stops when it does", () => {
    const { log, run, say } = narrator();
    let waiting = true;
    say("one", 5000, () => waiting);
    say("late", 1000, () => waiting);
    run(100);
    waiting = false;
    run(1000);
    expect(log).toEqual(["one", null]);
  });

  it("turns the page before anything else is said", () => {
    const { s, log, run, say } = narrator();
    say("yesterday", 5000);
    say("still yesterday");
    run(200);
    s.say({ kind: "card", text: "Tuesday" }, { ms: 1000 });
    say("today");
    run(600);
    expect(log).toEqual(["yesterday", null, "Tuesday"]);
    run(1600);
    expect(log.at(-1)).toBe("today");
  });

  it("lets old news go when too much happens at once, and holds its breath on pause", () => {
    const { s, log, run, say } = narrator();
    run(50);
    for (const t of ["a", "b", "c", "d", "e"]) say(t);
    run(50);
    expect(log).toEqual(["c"]);
    for (let i = 0; i < 100; i++) s.update(0);
    expect(log).toEqual(["c"]);
    s.clear();
    expect(log).toEqual(["c", null]);
    run(5000);
    expect(log).toEqual(["c", null]);
  });
});
