import type { SimulationStartedEvent } from "../types/messages";

/** Is this the run we have been following, picked up where it stopped? Then
 *  what has happened in it has happened. Anything else is a new one. */
export const goesOn = (start: SimulationStartedEvent, runId: string | null): boolean =>
  start.resumed_from_day != null && !!start.run_id && start.run_id === runId;
