import { afterEach, describe, expect, it, vi } from "vitest";
import { nameScenario, resolveDemoScenarioId, type DemoManifest } from "./demoMode";

vi.mock("../lib/assetUrl", () => ({ appUrl: (path: string) => path }));

const manifest: DemoManifest = {
  default: "election", scenarios: ["budget", "election"],
  towns: { election: ["dover", "salem"], budget: ["millbrook", "salem"] },
};
const at = (address: string) => {
  const url = new URL(address, "https://example.org/township/");
  vi.stubGlobal("window", {
    location: url,
    history: { state: null, replaceState: (_: unknown, __: string, to: URL) => at(to.href) },
  });
};
afterEach(() => vi.unstubAllGlobals());

describe("which scenario an address leads to", () => {
  it.each([
    ["", "election"],
    ["?scenario=budget", "budget"],
    ["?scenario=gone#/map", "election"],
    ["#/town/dover", "election"],
    // A link that only names a town finds the scenario the town is in.
    ["#/town/millbrook", "budget"],
    ["#/town/salem", "election"],
    ["#/town/atlantis", "election"],
    ["?scenario=election#/town/millbrook", "election"],
  ])("%s", (address, id) => {
    at(address);
    expect(resolveDemoScenarioId(manifest)).toBe(id);
  });

  it("is written into the address, for a reload or a link", () => {
    at("?feed=campaign#/town/millbrook");
    nameScenario("budget");
    expect(window.location.href).toBe("https://example.org/township/?feed=campaign&scenario=budget#/town/millbrook");
  });
});
