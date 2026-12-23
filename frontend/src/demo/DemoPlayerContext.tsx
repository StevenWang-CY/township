/* ── DemoPlayerContext ───────────────────────────────────────
 * The recording being replayed, for whoever shows or drives it. Null in live
 * builds, so replay controls render nothing there.
 *
 * `usePlayback` reads one thing and re-renders only when that changes;
 * `useDemoPlayer` is all of it, several times a second.
 * ─────────────────────────────────────────────────────────── */

import { createContext, useCallback, useContext, useMemo, useSyncExternalStore } from "react";
import { playerOf, type DemoPlayer } from "../hooks/useDemoFeed";
import type { Same } from "../lib/store";
import { useSelected } from "../lib/store";
import type { EngineView, ReplayEngine } from "./engine";

export interface Replay { engine: ReplayEngine; scenarioId: string }
export const DemoPlayerContext = createContext<Replay | null>(null);

const never = () => () => {};

export function useEngine(): ReplayEngine | null {
  return useContext(DemoPlayerContext)?.engine ?? null;
}

export function useDemoPlayer(): DemoPlayer | null {
  const replay = useContext(DemoPlayerContext);
  const view = useSyncExternalStore(replay?.engine.subscribe ?? never, () => replay?.engine.view ?? null);
  return useMemo(() => (replay && view ? playerOf(replay.engine, view, replay.scenarioId) : null), [replay, view]);
}

/** One thing about the playback, or `none` when nothing is being replayed. */
export function usePlayback<T>(select: (view: EngineView) => T, none: T, same?: Same<T>): T {
  const engine = useEngine();
  const store = useMemo(() => ({
    subscribe: engine?.subscribe ?? never,
    get: () => engine?.view ?? null,
  }), [engine]);
  const read = useCallback((view: EngineView | null) => (view ? select(view) : none), [select, none]);
  return useSelected(store, read, same);
}
