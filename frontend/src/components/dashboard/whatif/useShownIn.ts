/** useShownIn — where in town a headline can be watched arriving. */
import { useEffect, useState } from "react";
import { DEMO_MODE, demoUrl } from "../../../demo/demoMode";
import { useScenario } from "../../../hooks/useScenario";
import type { TownStory } from "../../../lib/story/types";
import type { Happening } from "./happenings";

/**
 * A town's cut of a recording lingers on some headlines and passes over the
 * rest, so only the first kind is worth sending anybody to see. `ready` holds
 * this back until the recording itself has arrived.
 */
export function useShownIn(h: Happening | undefined, ready: boolean): { town: string; from: number } | null {
  const { demoFeed, scenario } = useScenario();
  const [cuts, setCuts] = useState<TownStory[]>([]);
  const file = demoFeed?.file;

  useEffect(() => {
    if (!DEMO_MODE || !file || !ready) return;
    const abort = new AbortController();
    const cutOf = (town: string) => fetch(demoUrl(file.replace(/\.json$/, `.story.${town}.json`)), { signal: abort.signal })
      .then((r) => (r.ok ? (r.json() as Promise<TownStory>) : null)).catch(() => null);
    void Promise.all(scenario.towns.map((t) => cutOf(t.id))).then((all) => {
      if (!abort.signal.aborted) setCuts(all.filter((c) => c !== null));
    });
    return () => abort.abort();
  }, [file, ready, scenario.towns]);

  for (const cut of cuts) {
    const step = cut.steps.find((s) => s.kind === "news" && s.headline === h?.headline);
    if (step) return { town: cut.town, from: step.from };
  }
  return null;
}
