import { describe, expect, it } from "vitest";
import { feelingLine, openingLine, partingLine, waitingLine } from "./meetingWords";

const tom = { short: "Tom", full: "Tom Kowalski", plural: false };
const vargas = { short: "Carmen and Alejandro", full: "Carmen and Alejandro Vargas", plural: true };

describe("how things stand between you", () => {
  it("is said only when it turns", () => {
    expect(feelingLine(0, 12, tom)).toBeNull();
    expect(feelingLine(48, 55, tom)).toBe("Tom counts you as a friend now.");
    expect(feelingLine(3, -4, vargas)).toBe("Carmen and Alejandro have grown guarded with you.");
    expect(feelingLine(-28, -40, tom)).toBe("Tom does not trust you.");
  });

  it("is summed up at the end of a visit, or left alone", () => {
    expect(partingLine(0, 9, tom)).toBe("You got along well.");
    expect(partingLine(20, 14, tom)).toBe("It did not go well.");
    expect(partingLine(10, 11, tom)).toBeNull();
    expect(partingLine(-5, 6, tom)).toBe("Tom is warming to you.");
  });

  it("opens a meeting without a number in it", () => {
    expect(openingLine(tom, false, 0, true)).toBe("You walked up to Tom. You had not met before.");
    expect(openingLine(tom, false, 0, false)).toBe("You stopped Tom for a word. You had not met before.");
    expect(openingLine(vargas, true, -60, true)).toBe("You found Carmen and Alejandro again. Carmen and Alejandro were not glad to see you.");
    expect(waitingLine("them", true, vargas)).toBe("Carmen and Alejandro are still thinking. It can take up to a minute.");
  });
});
