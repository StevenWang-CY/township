/** useColumns — the days of the run in hand, or the hours of a one-day run. */
import { useMemo } from "react";
import { useEngine } from "../../demo/DemoPlayerContext";
import type { WsState } from "../../hooks/useWebSocket";
import { useScenario } from "../../hooks/useScenario";
import { columnsOf, type Column } from "./model/timeline";

export function useColumns({ runPlan, totalRounds }: WsState): Column[] {
  const { roundPlan, totalRounds: planned } = useScenario();
  const engine = useEngine();
  // At its very start a recording has not said how long it is, but it knows.
  const opening = runPlan.length === 0 ? engine?.eventAt(0) : undefined;
  const plan = (opening?.type === "simulation_started" && opening.plan) || runPlan;
  const rounds = totalRounds || planned;
  return useMemo(() => columnsOf(plan, roundPlan, rounds), [plan, roundPlan, rounds]);
}
