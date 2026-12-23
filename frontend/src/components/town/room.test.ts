import { describe, expect, it } from "vitest";
import { aside, beside, meets, type Box } from "./room";

/** A card over somebody whose hair ends at y = 200, in the middle of its width. */
const card: Box = { x: 100, y: 110, w: 240, h: 80 };
const speaker = card.x + card.w / 2;
const moved = ({ dx, dy }: { dx: number; dy: number }): Box => ({ ...card, x: card.x + dx, y: card.y + dy });

describe("a card of words", () => {
  it("stays over its speaker when nobody is in the way", () => {
    expect(aside(card, [])).toEqual({ dx: 0, dy: 0 });
    expect(aside(card, [{ x: 400, y: 120, w: 50, h: 50 }])).toEqual({ dx: 0, dy: 0 });
  });

  it("steps off the face of somebody at its side, and its tail still reaches the speaker", () => {
    const face: Box = { x: 90, y: 140, w: 50, h: 50 };
    const step = aside(card, [face]);
    expect(meets(moved(step), face, 0)).toBe(false);
    expect(step.dy).toBe(0);
    expect(speaker).toBeGreaterThan(moved(step).x + 15);
    expect(speaker).toBeLessThan(moved(step).x + card.w - 15);
  });

  it("goes over the hair of somebody right behind the speaker", () => {
    const face: Box = { x: 190, y: 160, w: 50, h: 50 };
    const step = aside(card, [face]);
    expect(step.dx).toBe(0);
    expect(meets(moved(step), face, 0)).toBe(false);
  });

  it("does not leave its speaker for somebody far up the picture", () => {
    expect(aside(card, [{ x: 195, y: 100, w: 50, h: 50 }])).toEqual({ dx: 0, dy: 0 });
  });

  it("does not uncover one face to cover another", () => {
    const left: Box = { x: 90, y: 140, w: 50, h: 50 };
    const right: Box = { x: 345, y: 140, w: 50, h: 50 };
    const after = moved(aside(card, [left, right]));
    expect(meets(after, right, 0)).toBe(false);
  });

  it("takes no step the picture would undo", () => {
    const face: Box = { x: 90, y: 140, w: 50, h: 50 };
    const wall = (at: Box): Box => ({ ...at, x: Math.min(at.x, card.x) });
    expect(aside(card, [face], undefined, wall).dx).toBe(0);
  });

  it("goes to the side of its own speaker where the picture has no room over them", () => {
    const own: Box = { x: speaker - 22, y: 140, w: 44, h: 44 };
    expect(meets(moved(aside(card, [own], own)), own, 0)).toBe(false);
  });

  it("does not lie under the camera's buttons", () => {
    expect(beside(card, [{ x: 320, y: 100, w: 36, h: 140 }], 8)).toBe(320 - 8 - card.w);
    expect(beside(card, [{ x: 500, y: 100, w: 36, h: 140 }], 8)).toBe(card.x);
  });
});
