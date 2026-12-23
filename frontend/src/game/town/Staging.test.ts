import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AgentSprite } from "../AgentSprite";
import { advanceStage } from "./clock";
import { Staging, type StagingHost, type TalkKind } from "./Staging";
import type { Pt } from "./formation";

/** Somebody with legs: they get wherever they are going when told to. */
class Body {
  active = true;
  x: number;
  currentDirection = "down";
  goal: Pt | null = null;
  indoors = false;
  private done?: () => void;
  walks = 0;
  constructor(readonly agentId: string, x: number, public y = 100) { this.x = x; }
  isWalking() { return this.goal !== null; }
  isIndoors() { return this.indoors; }
  moveToPosition(x: number, y: number, done?: () => void) {
    if (Math.hypot(x - this.x, y - this.y) < 5) return done?.();
    this.walks++;
    this.goal = { x, y };
    this.done = done;
  }
  arrive() {
    if (!this.goal) return;
    Object.assign(this, this.goal);
    this.goal = null;
    this.done?.();
  }
  stopAt(x: number, y: number) { this.x = x; this.y = y; this.goal = null; }
  face(d: string) { this.currentDirection = d; }
  faceToward() {}
  setActivity() {}
  hold() {}
  releaseHold() {}
  playGesture() {}
  murmur() {}
  nudgeTo() {}
  say() { return null; }
}

interface Timer { at: number; fn: () => void }

function town(...bodies: Body[]) {
  let now = 0;
  let timers: Timer[] = [];
  const scene = {
    data: new Map(),
    time: { delayedCall: (ms: number, fn: () => void) => { const t = { at: now + ms, fn }; timers.push(t); return { remove: () => { timers = timers.filter((q) => q !== t); }, hasDispatched: false }; } },
  } as unknown as Phaser.Scene;
  const settled = vi.fn();
  const claimed = new Map<string, Pt>();
  const asked: TalkKind[] = [];
  const host: StagingHost = {
    scene,
    body: (id) => bodies.find((b) => b.agentId === id) as unknown as AgentSprite,
    meetingPoints: (_ids, _place, _near, kind) => { asked.push(kind); return [{ x: 400, y: 300 }]; },
    standable: () => true,
    occupied: () => false,
    claim: (_id, agentId, at) => { claimed.set(agentId, at); },
    release: (agentId) => { claimed.delete(agentId); },
    goHome: () => {},
    bond: () => ({ agree: true, opposed: false }),
    onSettled: (talk) => settled(talk.kind),
  };
  const staging = new Staging(host);
  const wait = (ms: number) => {
    for (const end = now + ms; now < end;) {
      now += 100;
      const due = timers.filter((t) => t.at <= now);
      timers = timers.filter((t) => t.at > now);
      for (const t of due) t.fn();
      staging.update(advanceStage(scene, 100));
    }
  };
  return { staging, wait, settled, claimed, asked };
}

describe("people the story will come to", () => {
  let [ana, ben, cy]: Body[] = [];
  beforeEach(() => { [ana, ben, cy] = [new Body("ana", 0), new Body("ben", 900), new Body("cy", 40)]; });
  const next = { id: "t1", participants: ["ana", "ben"], location: "Mill", coming: true };

  it("find each other before it does, and are not sent anywhere again", () => {
    const { staging, wait, settled, asked } = town(ana, ben);
    const talk = staging.begin(next, "murmur")!;
    expect(asked).toEqual(["staged"]);
    expect(staging.staged()).toBeUndefined();
    expect(staging.isAwaited("ana")).toBe(true);
    ana.arrive();
    ben.arrive();
    wait(1000);
    expect(talk.settled).toBe(true);
    expect(settled).not.toHaveBeenCalledWith("staged");

    expect(staging.begin({ ...next, coming: undefined }, "staged")).toBe(talk);
    expect(staging.staged()).toBe(talk);
    expect(staging.isReady("t1")).toBe(true);
    wait(200);
    expect(settled.mock.calls.filter(([kind]) => kind === "staged")).toHaveLength(1);
    expect([ana.walks, ben.walks]).toEqual([1, 1]);
  });

  it("set off as each of them is free, and the first waits for the other", () => {
    const { staging, wait } = town(ana, ben);
    const talk = staging.begin({ ...next, free: ["ana"] }, "murmur")!;
    expect([ana.isWalking(), ben.isWalking()]).toEqual([true, false]);
    expect(staging.isAwaited("ben")).toBe(false);
    ana.arrive();
    wait(3000);
    expect(talk.settled).toBe(false);
    staging.begin({ ...next, free: ["ben"] }, "murmur");
    expect(ben.isWalking()).toBe(true);
    ben.arrive();
    wait(1000);
    expect(talk.settled).toBe(true);
    expect(ana.walks).toBe(1);
  });

  it("are not called away by small talk, and nobody is left out when it begins", () => {
    const { staging } = town(ana, ben, cy);
    staging.begin({ ...next, free: ["ana"] }, "murmur");
    expect(staging.begin({ id: "m", participants: ["ana", "cy"] }, "murmur")).toBeNull();
    expect(staging.talkOf("ana")?.id).toBe("t1");
    staging.begin({ ...next, coming: undefined }, "staged");
    expect(ben.isWalking()).toBe(true);
    expect(staging.talkOf("ben")?.kind).toBe("staged");
  });
});

describe("a word in passing", () => {
  it("is for people who are together already, and moves nobody", () => {
    const [ana, cy, ben] = [new Body("ana", 0), new Body("cy", 40), new Body("ben", 900)];
    const { staging } = town(ana, cy, ben);
    expect(staging.begin({ id: "far", participants: ["ana", "ben"], brief: true }, "murmur")).toBeNull();
    expect(ben.walks).toBe(0);
    expect(staging.begin({ id: "near", participants: ["ana", "cy"], brief: true }, "murmur")).not.toBeNull();
    expect([ana.walks, cy.walks]).toEqual([0, 0]);
  });
});
