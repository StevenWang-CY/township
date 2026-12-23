/**
 * usePerson — everything the record holds about one resident, right now.
 *
 * Reads the shared chronicle and rebuilds a person's record only when
 * something happens to them, so a page about Tom sits still while the rest of
 * the town goes on talking.
 */
import { useMemo } from "react";
import { useScenario } from "../../hooks/useScenario";
import type { WsState } from "../../hooks/useWebSocket";
import type { AgentState } from "../../types/messages";
import { typeset } from "../../lib/story/cut";
import { displayNames, type DisplayName, type Named } from "../../lib/story/names";
import { chronicleOf } from "./chronicle";
import { buildRecord, type PersonRecord } from "./record";

/** The part of the town's state a person's page reads. */
export type TownRecord = Pick<
  WsState,
  "events" | "eventCursor" | "eventHistoryStart" | "opinionHistory" | "agentTowns" | "agentPositions" | "worldClock" | "calendar"
> & Partial<Pick<WsState, "runPlan">>;

export type Names = (agentId: string, fallback?: string) => DisplayName;

const UNKNOWN: DisplayName = { short: "someone", full: "Someone", plural: false };

/** Names as they are printed: O’Brien, not O'Brien. */
function printed(people: readonly Named[]): Record<string, DisplayName> {
  return Object.fromEntries(Object.entries(displayNames(people)).map(([id, n]) => [id, { ...n, short: typeset(n.short), full: typeset(n.full) }]));
}

/** What everyone is called. Pass a roster that keeps its identity between events. */
export function useNames(people: Record<string, Named>): Names {
  return useMemo(() => {
    const known = printed(Object.values(people));
    return (agentId, fallback) => known[agentId]
      ?? (fallback ? printed([{ id: agentId, name: fallback, town: "" }])[agentId] : undefined)
      ?? UNKNOWN;
  }, [people]);
}

export function usePerson(ws: TownRecord, agent: Pick<AgentState, "id" | "tier">, names: Names): PersonRecord {
  const { optionIds, optionLabel, issueLabel, undecidedId } = useScenario();
  const { id: agentId } = agent;
  const written = agent.tier !== "neighbor";
  const chronicle = chronicleOf(ws);
  const { runPlan } = ws;
  // Moves only when an event concerns this person: the record's cache key.
  const version = `${chronicle.edition}:${chronicle.versionOf(agentId, ws.eventCursor)}`;
  return useMemo(
    () => buildRecord(agentId, {
      chronicle,
      history: ws.opinionHistory[agentId] ?? [],
      before: ws.eventCursor,
      written,
      lexicon: { optionIds, optionLabel, issueLabel },
      called: (id) => names(id).short,
      dateOf: (day) => runPlan?.find((r) => r.day === day)?.date ?? null,
    }, undecidedId),
    // `version` stands in for the events themselves.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [agentId, written, version, chronicle, names, runPlan, optionIds, optionLabel, issueLabel, undecidedId],
  );
}
