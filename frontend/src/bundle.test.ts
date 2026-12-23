import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * The game engine is over a megabyte. Only a town needs it, and even there the
 * title page can be read without it, so no page may reach it, however many
 * files away, except by loading it later.
 */

const SRC = import.meta.dirname;
const STATIC = /^\s*(?:import|export)\s+(?!type\b)(?:[^"';]*?\sfrom\s+)?["']([^"']+)["']/gm;

function resolveImport(from: string, spec: string): string | null {
  if (!spec.startsWith(".")) return null;
  const base = resolve(dirname(from), spec);
  return [base, `${base}.ts`, `${base}.tsx`, join(base, "index.ts"), join(base, "index.tsx")]
    .find((p) => existsSync(p) && statSync(p).isFile()) ?? null;
}

/** How `entry` comes to import `pkg` straight away, file by file, or null. */
function pathTo(pkg: string, entry: string): string[] | null {
  const from = new Map<string, string | null>([[entry, null]]);
  const queue = [entry];
  for (let file = queue.shift(); file; file = queue.shift()) {
    if (!/\.tsx?$/.test(file)) continue;
    for (const [, spec] of readFileSync(file, "utf8").matchAll(STATIC)) {
      if (spec === pkg) {
        const trail = [pkg];
        for (let at: string | null | undefined = file; at; at = from.get(at)) trail.unshift(at.slice(SRC.length + 1));
        return trail;
      }
      const next = resolveImport(file, spec);
      if (next && !from.has(next)) { from.set(next, file); queue.push(next); }
    }
  }
  return null;
}

describe("what each page downloads", () => {
  it.each(["main.tsx", "components/TownView.tsx", "components/DistrictMap.tsx", "components/Dashboard.tsx", "components/GodsView.tsx", "components/OnboardingView.tsx"])(
    "%s does not carry the game engine", (page) => { expect(pathTo("phaser", join(SRC, page))).toBeNull(); },
  );

  it("the stage does", () => { expect(pathTo("phaser", join(SRC, "game/stage.ts"))).not.toBeNull(); });
});
