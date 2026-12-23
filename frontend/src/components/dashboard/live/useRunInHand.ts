/**
 * useRunInHand — the run a live page is about.
 *
 * While one is on, that one. Otherwise the last one that ended, whoever started
 * it and whenever, read back from its record. Null of everything only where
 * nothing has ever happened.
 */
import { useScenario } from "../../../hooks/useScenario";
import type { WsState } from "../../../hooks/useWebSocket";
import { useFinishedRun, type FinishedRun } from "./useFinishedRun";
import { usePastRun } from "./usePastRun";

export interface RunInHand {
  /** Everything the page has to go by. */
  ws: WsState;
  /** The same, when it was read back from a record with nothing trimmed. */
  past: WsState | null;
  /** The run, once it is over. */
  over: FinishedRun | null;
  /** There may be one, and it has not come yet. */
  looking: boolean;
}

export function useRunInHand(ws: WsState): RunInHand {
  const { scenario } = useScenario();
  const running = ws.simulationRunning;
  const run = useFinishedRun(scenario.id, running);
  const begun = ws.totalRounds > 0;
  const read = usePastRun(!begun && run ? run.id : null);
  const past = begun ? null : read.state;
  return {
    ws: past ?? ws, past,
    over: !running && run && (run.own || !begun) ? run : null,
    looking: !begun && (run === undefined || (run !== null && !past && !read.lost)),
  };
}
