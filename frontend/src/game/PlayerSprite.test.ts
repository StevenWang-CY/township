import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("phaser", () => ({ default: {} }));
vi.mock("./AgentSprite", () => ({
  AgentSprite: class {
    x = 0;
    y = 0;
    isMoving = false;
    currentDirection = "down";
    done?: () => void;
    setPosition(x: number, y: number) { this.x = x; this.y = y; return this; }
    getWalkVector() { return this.isMoving ? { x: 1, y: 0 } : null; }
    stopWalk() { this.isMoving = false; }
    walkPath(path: unknown[], onComplete?: () => void) {
      if (path.length === 0) { onComplete?.(); return; }
      this.isMoving = true;
      this.done = () => { this.isMoving = false; onComplete?.(); };
    }
  },
}));

import { PlayerSprite } from "./PlayerSprite";

afterEach(() => vi.unstubAllGlobals());

/** The parts of a player these tests hold. */
interface Body {
  x: number;
  y: number;
  isMoving: boolean;
  keys: Record<string, { isDown: boolean }>;
  done?: () => void;
  drive(ms: number): void;
  isWalking(): boolean;
  walkPath(path: Array<{ x: number; y: number }>, onComplete?: () => void): void;
}

/** A player standing at (100, 100) in a town with whatever walls are given. */
function player(blocked: (x: number, y: number) => boolean = () => false) {
  vi.stubGlobal("HTMLElement", class {});
  vi.stubGlobal("document", { activeElement: null });
  const p = Object.create(PlayerSprite.prototype) as Body;
  Object.assign(p, {
    x: 100, y: 100, vx: 0, vy: 0, stuck: false, isMoving: false, inputEnabled: true, currentDirection: "down",
    keys: {}, scene: { time: { now: 0 } }, world: { blocked },
  });
  const press = (...names: string[]) => { for (const k of Object.keys(p.keys)) delete p.keys[k]; for (const n of names) p.keys[n] = { isDown: true }; };
  const run = (ms: number) => { for (let t = 0; t < ms; t += 16) p.drive(16); };
  return { p, press, run };
}

describe("the player's own two feet", () => {
  it("leans into a walk and comes to rest, rather than switching on and off", () => {
    const { p, press, run } = player();
    press("right");
    p.drive(16);
    const first = p.x - 100;
    run(400);
    const x = p.x;
    p.drive(16);
    expect(first).toBeLessThan((p.x - x) * 0.5);
    press();
    p.drive(16);
    expect(p.isWalking()).toBe(true);
    run(200);
    expect(p.isWalking()).toBe(false);
  });

  it("is no faster on the diagonal", () => {
    const a = player();
    a.press("right");
    a.run(1000);
    const b = player();
    b.press("right", "down");
    b.run(1000);
    expect(Math.hypot(b.p.x - 100, b.p.y - 100)).toBeLessThanOrEqual(a.p.x - 100 + 1);
  });

  it("slides along a wall, and stands still instead of walking into one", () => {
    const { p, press, run } = player((x) => x > 110);
    press("right", "down");
    run(600);
    expect(p.x).toBeLessThanOrEqual(110);
    expect(p.y).toBeGreaterThan(110);
    press("right");
    run(900);
    expect(p.isWalking()).toBe(false);
  });

  it("gives a scripted walk up to the first key, and leaves it alone otherwise", () => {
    const { p, press } = player();
    const arrived = vi.fn();
    p.walkPath([{ x: 200, y: 100 }], arrived);
    p.drive(16);
    expect(p.isWalking()).toBe(true);
    press("left");
    p.drive(16);
    p.done = undefined;
    expect(arrived).not.toHaveBeenCalled();
    expect(p.isMoving).toBe(false);
  });

  it("keeps an approach going while the button that started it has focus", () => {
    const { p } = player();
    class Button { tagName = "BUTTON"; isContentEditable = false; closest() { return null; } }
    vi.stubGlobal("HTMLElement", Button);
    vi.stubGlobal("document", { activeElement: new Button() });
    const arrived = vi.fn();
    p.walkPath([{ x: 140, y: 150 }], arrived);
    p.drive(16);
    expect(p.isWalking()).toBe(true);
    p.done?.();
    expect(arrived).toHaveBeenCalledOnce();
  });
});
