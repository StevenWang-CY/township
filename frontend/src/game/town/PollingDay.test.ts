import { describe, expect, it } from "vitest";
import { Clock, Walker } from "../testing/street";
import { PollingDay, type PollingHost } from "./PollingDay";

const BOX = { x: 600, y: 300, facing: "left" };

function pollsWith(...ids: string[]) {
  const clock = new Clock();
  const people = ids.map((id, i) => new Walker(id, 300 + i * 40, 500));
  const talking = new Set<string>();
  const drops: string[] = [];
  const polls = new PollingDay({
    scene: clock,
    map: { resolve: (name: string) => name, landmarks: [], freeNear: (x: number, y: number) => ({ x, y }), spots: { spotsOf: () => [], release() {}, reserveAt() {} } },
    civic: () => ({
      isPollingOpen: () => true, getVotingPlace: () => BOX, getPollingPlace: () => ({ name: "Hall", x: 584, y: 280 }),
      getBallotQueueSlots: (n: number) => Array.from({ length: n }, (_, i) => ({ x: 576 - 28 * i, y: 326 })),
    }),
    residents: () => people, busy: (id: string) => talking.has(id), excuse() {}, borrow() {}, goHome() {}, onDrop: () => drops.push("drop"),
  } as unknown as PollingHost);
  const run = (ms: number) => clock.run(ms, (frame) => { for (const p of people) p.tick(frame); });
  const until = (done: () => boolean) => { for (let i = 0; i < 1200 && !done(); i++) run(50); };
  return { polls, people, talking, drops, run, until };
}

describe("polling day", () => {
  it("lets everybody vote, one at a time, however many come at once", () => {
    const ids = Array.from({ length: 20 }, (_, i) => `v${i}`);
    const { polls, people, drops, run } = pollsWith(...ids);
    for (const id of ids) polls.cast(id);
    run(4000);
    const waiting = people.filter((p) => !p.decided).map((p) => { const at = p.goal ?? p; return `${Math.round(at.x)},${Math.round(at.y)}`; });
    expect(new Set(waiting).size, "nobody is sent to somebody else's place in line").toBe(waiting.length);
    run(600_000);
    expect(people.every((p) => p.decided)).toBe(true);
    expect(drops).toHaveLength(20);
    expect(polls.active).toBe(false);
  });

  it("forgets a ballot in progress when we go back to before it", () => {
    const { polls, people: [ann], run, until } = pollsWith("ann");
    polls.cast("ann", { lead: true });
    until(() => ann.activity === "voting");
    run(300);
    // What a jump does: the polls are cleared and Ann is put where the record has her.
    polls.reset();
    ann.stopAt(100, 100);
    ann.setDecided(null);
    ann.setActivity("idle");
    run(5000);
    expect(ann.decided).toBe(false);
    expect(polls.cast("ann", { lead: true }), "she votes when her time comes").toBe(true);
  });

  it("says when the voter the story is with has got to the box", () => {
    const { polls, people: [ann], until } = pollsWith("ann", "ben");
    expect(polls.hasArrived("ann"), "nobody waits for somebody who is not coming").toBe(true);
    polls.cast("ann", { lead: true });
    expect(polls.hasArrived("ann")).toBe(false);
    until(() => polls.hasArrived("ann"));
    expect(Math.hypot(ann.x - BOX.x, ann.y - BOX.y)).toBeLessThan(2);
    expect(ann.decided, "they still have the paper in their hand").toBe(false);
    until(() => ann.decided);
    expect(polls.hasArrived("ann")).toBe(true);
  });

  it("goes on when somebody is called away on the last steps to the box", () => {
    const { polls, people: [mike, lin, jen], talking, run, until } = pollsWith("mike", "lin", "jen");
    polls.cast("mike");
    until(() => Math.hypot(mike.x - BOX.x, mike.y - BOX.y) < 60);
    // A talk on stage takes him: another walk replaces the one to the box.
    talking.add("mike");
    mike.moveToPosition(100, 700);
    polls.calledAway("mike");
    polls.cast("lin");
    polls.cast("jen");
    polls.result("yes");
    run(60_000);
    expect([mike.decided, lin.decided, jen.decided]).toEqual([true, true, true]);
    expect(mike.stamps, "he was not stamped at a box he never reached").toEqual(["silent"]);
    expect(polls.active).toBe(false);
  });
});
