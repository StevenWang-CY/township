/** usePastRun — a run that is over, read back from its record into the state it
 *  ended in, so that its ledger is the same page a live one would be. */
import { useEffect, useState } from "react";
import { initialState, replayReducer, type WsState } from "../../../hooks/useWebSocket";
import { fetchJson } from "../../../lib/fetchJson";
import type { SimulationEvent } from "../../../types/messages";

/** As many events at a time as can be read between two frames. */
const SLICE = 600;

/** The state a record leaves behind, or null when nobody wants it any more. */
export async function readBack(events: readonly SimulationEvent[], wanted: () => boolean = () => true): Promise<WsState | null> {
  let state = initialState;
  for (let i = 0; i < events.length; i += SLICE) {
    if (!wanted()) return null;
    for (const payload of events.slice(i, i + SLICE)) state = replayReducer(state, { type: "EVENT", payload });
    await new Promise((next) => setTimeout(next));
  }
  return state;
}

/** Null while it is on its way, and when it cannot be read: `lost` says which. */
export function usePastRun(id: string | null): { state: WsState | null; lost: boolean } {
  const [read, setRead] = useState<{ id: string; state: WsState | null } | null>(null);
  useEffect(() => {
    if (!id) return;
    const ctrl = new AbortController();
    const wanted = () => !ctrl.signal.aborted;
    fetchJson<{ events: SimulationEvent[] }>(`/api/runs/${encodeURIComponent(id)}/export`, { signal: ctrl.signal, tries: 2 })
      .then((record) => readBack(record.events, wanted))
      .catch(() => null)
      .then((state) => { if (wanted()) setRead({ id, state }); });
    return () => ctrl.abort();
  }, [id]);
  const mine = read?.id === id ? read : null;
  return { state: mine?.state ?? null, lost: mine !== null && mine.state === null };
}
