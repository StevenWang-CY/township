import { describe, expect, it, vi } from "vitest";

vi.mock("phaser", () => ({ default: {} }));
const { composeTownAmbience } = await import("./SceneAmbience");

/** Ponds and birds, on a clock that runs as fast as the test likes. */
function hoursOf(hours: number): { alive: number; held: number } {
  let now = 0;
  let going: Array<{ at: number; every: number; then: () => void }> = [];
  const after = (ms: number, then: () => void, every = 0) => {
    const item = { at: now + ms, every, then };
    going.push(item);
    return item;
  };
  let let_go = 0;
  const ends = (item: object) => () => { let_go++; going = going.filter((g) => g !== item); };
  const picture = () => {
    const at: Record<string, unknown> = { active: true, x: 0, y: 0, height: 40, texture: { key: "" } };
    for (const verb of ["setDepth", "setAlpha", "setFlipX", "setTint", "setTexture", "setOrigin", "setPosition", "setVisible", "setDisplaySize", "setFrame"]) at[verb] = () => at;
    at.destroy = () => { if (at.active) let_go++; at.active = false; };
    return at;
  };
  const scene = {
    textures: { exists: () => true }, add: { image: picture },
    time: {
      delayedCall: (ms: number, then: () => void) => { const t = after(ms, then); return { remove: ends(t) }; },
      addEvent: (e: { delay: number; callback: () => void }) => { const t = after(e.delay, e.callback, e.delay); return { remove: ends(t) }; },
    },
    tweens: {
      add: (t: { duration: number; repeat?: number; onComplete?: () => void }) => { const g = after(t.duration, () => t.onComplete?.(), t.repeat === -1 ? t.duration : 0); return { stop: ends(g) }; },
      addCounter: (t: { duration: number; onComplete?: () => void }) => { after(t.duration, () => t.onComplete?.()); },
    },
  };
  const light = { stand() {}, addLamp() {}, clearLamps() {}, airTint: () => 0xffffff };
  const town = composeTownAmbience(scene as never, "harbor", [{ kind: "water-foam", x: 600, y: 400 }] as never, 1200, 800, { season: "spring", light: light as never });
  town.setPartOfDay("midday");
  for (; now < hours * 3_600_000; now += 100) {
    for (const g of going.filter((x) => x.at <= now)) {
      if (g.every) g.at += g.every;
      else going = going.filter((x) => x !== g);
      g.then();
    }
  }
  const alive = going.length;
  let_go = 0;
  town.destroy();
  return { alive, held: let_go };
}

describe("a town left open", () => {
  it("does not hold on to birds that have flown", () => {
    const [soon, later] = [hoursOf(0.25), hoursOf(3)];
    expect(soon.alive).toBeGreaterThan(0);
    expect(later.held).toBeLessThan(soon.held + 40);
  });
});
