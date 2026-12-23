import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isInteractiveTarget } from "./interactiveTarget";

class Control {
  constructor(public tagName: string, public isContentEditable = false, private slider = false) {}
  closest() { return this.slider ? this : null; }
}

beforeEach(() => vi.stubGlobal("HTMLElement", Control));
afterEach(() => vi.unstubAllGlobals());
const target = (tag: string, editable = false, slider = false) => new Control(tag, editable, slider) as unknown as EventTarget;

describe("shared interactive target guard", () => {
  it("leaves form, navigation and editable controls in control of their keys", () => {
    for (const tag of ["INPUT", "TEXTAREA", "SELECT", "BUTTON", "A"]) {
      expect(isInteractiveTarget(target(tag))).toBe(true);
    }
    expect(isInteractiveTarget(target("DIV", true))).toBe(true);
    expect(isInteractiveTarget(target("SPAN", false, true))).toBe(true);
  });

  it("allows game and page shortcuts from a canvas or unfocused document", () => {
    expect(isInteractiveTarget(null)).toBe(false);
    expect(isInteractiveTarget(target("CANVAS"))).toBe(false);
    expect(isInteractiveTarget(target("BODY"))).toBe(false);
  });
});
