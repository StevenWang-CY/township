/** Who lives in the district, before a live run has introduced anyone. */
import { useEffect, useState } from "react";
import { DEMO_MODE } from "../../demo/demoMode";
import { useScenario } from "../../hooks/useScenario";
import type { AgentState } from "../../types/messages";
import { rosterAgentsFromPayload } from "../residentRoster";

const NOBODY: AgentState[] = [];

export function useRoster(): AgentState[] {
  const { scenario, undecidedId } = useScenario();
  const [roster, setRoster] = useState(NOBODY);
  useEffect(() => {
    if (DEMO_MODE) return;
    const ctrl = new AbortController();
    fetch("/api/simulation/agents", { signal: ctrl.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setRoster(rosterAgentsFromPayload(d, scenario.towns.map((t) => t.id), undecidedId)))
      .catch(() => { /* offline: the town still draws, with nobody in it */ });
    return () => ctrl.abort();
  }, [scenario, undecidedId]);
  return roster;
}
