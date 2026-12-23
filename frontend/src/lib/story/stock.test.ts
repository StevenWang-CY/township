import { describe, expect, it } from "vitest";
import { isStock } from "./stock.ts";

describe("the engine's own sentences", () => {
  it.each([
    "Honestly, Hathaway is the only one talking straight about taxes.",
    "Between us, steady work close to home is the thing, and I don't hear a real answer on it from anyone.",
    "Mira, on rent I go back and forth. Nobody's convinced me yet.",
    "You know, That's what I've been saying about the unfunded pension liability.",
    "Between you and me, taxes has only gotten worse this year. That's the lens I'm bringing to this decision.",
    "You know how I feel about jobs — it hits people like us first. I'm listening for whoever actually addresses it.",
  ])("knows %j for what it is", (line) => { expect(isStock(line)).toBe(true); });

  it.each([
    "Honestly, I keep going back and forth, but where I've landed — for now — is Mejia.",
    "Look, I understand that anxiety completely. And yet I have to be honest with you.",
    "I keep coming back to what you said about the pills, Esperanza.",
    "You know what? Sit down. The coffee's on me.",
  ])("lets %j through", (line) => { expect(isStock(line)).toBe(false); });
});
