import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("phaser", () => ({ default: {} }));
vi.mock("../lib/motion", () => ({ reducedMotion: () => false }));
vi.mock("./SceneAmbience", () => ({ ensureStampTexture: (_scene: unknown, name: string) => name, ensureSingleTexture: () => "signal" }));

import { TrafficLayer, type TrafficLane } from "./TrafficLayer";
import type Phaser from "phaser";

afterEach(() => vi.restoreAllMocks());

describe("traffic continuity", () => {
  it("changes the sprite axis with a respawn lane and is the same car", () => {
    const random = vi.spyOn(Math, "random").mockReturnValue(0);
    const sprite = {
      texture: "", x: 0, y: 0, visible: false, flipX: false, flipY: false,
      setVisible(v: boolean) { this.visible = v; return this; },
      setFlipX(v: boolean) { this.flipX = v; return this; },
      setFlipY(v: boolean) { this.flipY = v; return this; },
      setTexture(key: string) { this.texture = key; return this; },
      setPosition(x: number, y: number) { this.x = x; this.y = y; return this; },
      setOrigin() { return this; },
      setDepth() { return this; },
    };
    const scene = { add: { image: (_x: number, _y: number, key: string) => { sprite.texture = key; return sprite; } } } as unknown as Phaser.Scene;
    const lanes: TrafficLane[] = [
      { dir: "e", road: "street", points: [{ x: 0, y: 40 }, { x: 400, y: 40 }] },
      { dir: "n", road: "avenue", points: [{ x: 80, y: 400 }, { x: 80, y: 0 }] },
    ];
    const traffic = new TrafficLayer(scene, lanes, [], [], { population: 1000, bodies: () => [] });
    expect(sprite.texture).toBe("car_red_h");
    random.mockReturnValue(0.99);
    for (let tick = 0; tick < 75; tick++) traffic.update(80);
    expect(sprite.visible).toBe(true);
    expect(sprite.texture).toBe("car_red_n");
    expect(sprite.flipY).toBe(false);
    expect(sprite.flipX).toBe(false);
    expect({ x: sprite.x, y: sprite.y }).toEqual({ x: 80, y: 400 });
  });
});
