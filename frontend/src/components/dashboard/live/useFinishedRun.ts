/** useFinishedRun — the last run of this scenario, and its own account of itself. */
import { useEffect, useState } from "react";

export interface FinishedRun {
  id: string;
  /** The run the server has in hand, which is the one this page is showing. */
  own: boolean;
  /** Markdown, when a recap was written. */
  recap: string | null;
  preset: string | null;
  /** Why it ended early, if it did. */
  stopped: string | null;
  /** Days it got through. */
  days: number | null;
}

interface Listed { run_id: string; scenario_id?: string | null }
interface Detail { recap_markdown?: string | null; preset?: string | null; stopped_reason?: string | null; days?: number | null }

/** A finished run reaches the shelf a moment after its last event. */
const LOOK_AGAIN_MS = 1600;
const LOOKS = 10;

const json = <T,>(url: string) => fetch(url).then((r) => (r.ok ? (r.json() as Promise<T>) : null)).catch(() => null);

/** Undefined while we are looking, null when nothing has ever been run here. */
export function useFinishedRun(scenarioId: string, running: boolean): FinishedRun | null | undefined {
  const [run, setRun] = useState<FinishedRun | null>();
  useEffect(() => {
    if (running) return;
    let current = true;
    let timer = 0;
    const look = async (left: number) => {
      const [status, all] = await Promise.all([
        json<{ run_id?: string | null }>("/api/simulation/status"), json<{ runs?: Listed[] }>("/api/runs"),
      ]);
      if (!current) return;
      // Another scenario's story under this one's question reads as a mistake.
      const shelf = (all?.runs ?? []).filter((r) => !r.scenario_id || r.scenario_id === scenarioId);
      const own = status?.run_id ? shelf.find((r) => r.run_id === status.run_id) : undefined;
      if (status?.run_id && !own && left > 0) {
        timer = window.setTimeout(() => void look(left - 1), LOOK_AGAIN_MS);
        return;
      }
      const found = own ?? shelf[0];
      if (!found) return setRun(null);
      const detail = await json<Detail>(`/api/runs/${encodeURIComponent(found.run_id)}`);
      if (!current) return;
      setRun({
        id: found.run_id, own: Boolean(own), recap: detail?.recap_markdown ?? null,
        preset: detail?.preset ?? null, stopped: detail?.stopped_reason ?? null, days: detail?.days ?? null,
      });
    };
    void look(LOOKS);
    return () => { current = false; window.clearTimeout(timer); };
  }, [scenarioId, running]);
  return running ? null : run;
}
