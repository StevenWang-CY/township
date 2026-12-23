/** useImagined — the developments a scenario keeps that nobody has lived through. */
import { useEffect, useState } from "react";
import { DEMO_MODE, demoUrl } from "../../../demo/demoMode";

export interface Imagined { id: string; name: string; description: string }

export function useImagined(scenarioId: string): Imagined[] {
  const [list, setList] = useState<Imagined[]>([]);
  useEffect(() => {
    const abort = new AbortController();
    fetch(DEMO_MODE ? demoUrl(`${scenarioId}-god-scenarios.json`) : "/api/gods-view/scenarios", { signal: abort.signal })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((data: Imagined[] | { scenarios?: Imagined[] }) => setList(Array.isArray(data) ? data : data.scenarios ?? []))
      // The page is whole without them.
      .catch(() => {});
    return () => abort.abort();
  }, [scenarioId]);
  return list;
}
