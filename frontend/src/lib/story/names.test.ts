import { describe, expect, it } from "vitest";
import { displayNames, type Named } from "./names.ts";

const who = (name: string, town = "dover", tier: Named["tier"] = "voice"): Named => ({ id: name, name, town, tier });
const short = (roster: Named[]) => Object.fromEntries(Object.entries(displayNames(roster)).map(([id, n]) => [id, n.short]));

describe("what a neighbor calls someone", () => {
  it("uses the nickname people use, and keeps the surname for when it is needed", () => {
    expect(displayNames([who("Margaret \"Peggy\" O'Brien")])).toEqual({
      "Margaret \"Peggy\" O'Brien": { short: "Peggy", full: "Peggy O'Brien", plural: false },
    });
  });

  it("keeps both halves of a couple", () => {
    expect(displayNames([who("Carmen & Alejandro Vargas")])["Carmen & Alejandro Vargas"])
      .toEqual({ short: "Carmen and Alejandro", full: "Carmen and Alejandro Vargas", plural: true });
  });

  it("calls a rabbi a rabbi", () => {
    expect(displayNames([who("Rabbi Daniel Goldstein")])["Rabbi Daniel Goldstein"])
      .toEqual({ short: "Rabbi Goldstein", full: "Rabbi Daniel Goldstein", plural: false });
  });

  it("tells two people in one town apart, and leaves the written one alone", () => {
    expect(short([who("Rosa Chen"), who("Rosa Martínez", "dover", "neighbor"), who("Chris Abbott", "dover", "neighbor"), who("Chris Brooks", "dover", "neighbor")]))
      .toEqual({ "Rosa Chen": "Rosa", "Rosa Martínez": "Rosa M.", "Chris Abbott": "Chris A.", "Chris Brooks": "Chris B." });
  });

  it("says as much of a surname as it takes, and no nonsense in between", () => {
    expect(short([who("Chris Alden", "dover", "neighbor"), who("Chris Abbott", "dover", "neighbor"), who("Pat Marsh", "dover", "neighbor"), who("Pat Marks", "dover", "neighbor")]))
      .toEqual({ "Chris Alden": "Chris Al.", "Chris Abbott": "Chris Ab.", "Pat Marsh": "Pat Marsh", "Pat Marks": "Pat Marks" });
  });

  it("does not mind a namesake in the next town, unless both are written residents who travel", () => {
    expect(short([who("Greg Hall", "dover", "neighbor"), who("Greg Wu", "randolph", "neighbor")])).toEqual({ "Greg Hall": "Greg", "Greg Wu": "Greg" });
    expect(short([who("Greg Hall"), who("Greg Wu", "randolph")])).toEqual({ "Greg Hall": "Greg H.", "Greg Wu": "Greg W." });
  });
});
