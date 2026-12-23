/**
 * useLedger — everything the page says, derived once and kept.
 *
 * The run's state is replaced many times a second while a town walks and
 * talks. Almost none of that changes what this page says, so each model below
 * depends only on the slice it reads, and the sections underneath can stand
 * still until somebody changes their mind.
 */
import { useMemo, useState } from "react";
import type { WsState } from "../../hooks/useWebSocket";
import { useScenario } from "../../hooks/useScenario";
import { mindChanges, type MindChange } from "../../lib/selectors";
import { lanesFor, threadsOf, type Thread } from "./model/stream";
import { columnOf, type Column } from "./model/timeline";
import { useColumns } from "./useColumns";

export interface Ledger {
  columns: Column[];
  /** The day we are on, or -1 before the first morning. */
  now: number;
  /** How much of that day has passed, 0..1. */
  progress: number;
  lanes: string[];
  threads: Thread[];
  changes: MindChange[];
  /** Residents per answer at this moment. */
  counts: Record<string, number>;
}

function sameThreads(a: readonly Thread[], b: readonly Thread[]): boolean {
  return a.length === b.length && a.every((t, i) => {
    const u = b[i];
    return t.id === u.id && t.start === u.start && t.sure === u.sure && t.moves.length === u.moves.length
      && t.moves.every((m, k) => m.to === u.moves[k].to && m.column === u.moves[k].column);
  });
}

/** Keep the last value for as long as the next one says the same. */
function useSteady<T>(value: T, same: (a: T, b: T) => boolean): T {
  const [kept, keep] = useState(value);
  if (kept === value || same(kept, value)) return kept;
  keep(value);
  return value;
}

export function useLedger(ws: WsState): Ledger {
  const { optionIds, undecidedId } = useScenario();
  const { agentRoster, opinionHistory, currentRound } = ws;
  const day = ws.calendar?.day ?? null;

  const columns = useColumns(ws);
  const now = ws.totalRounds > 0 ? columnOf(columns, { day, round: currentRound }) : -1;
  const today = columns[now];
  const progress = today ? (today.rounds.indexOf(currentRound) + 1) / today.rounds.length : 0;

  const lanes = useMemo(() => lanesFor(optionIds, undecidedId), [optionIds, undecidedId]);
  const residents = useMemo(() => Object.values(agentRoster), [agentRoster]);
  const threads = useSteady(
    useMemo(() => threadsOf(residents, opinionHistory, columns, undecidedId), [residents, opinionHistory, columns, undecidedId]),
    sameThreads,
  );
  // eslint-disable-next-line react-hooks/exhaustive-deps -- a new opinion is the only thing that can add a change; the rest of `ws` is only looked up in
  const latest = useMemo(() => mindChanges(ws, undecidedId), [opinionHistory, agentRoster, undecidedId]);
  const changes = useSteady(latest, (a, b) => a.length === b.length && a.every((c, i) => c === b[i]));

  const counts = useMemo(() => {
    const out: Record<string, number> = Object.fromEntries(lanes.map((id) => [id, 0]));
    for (const t of threads) {
      const stance = t.moves[t.moves.length - 1]?.to ?? t.start;
      out[stance] = (out[stance] ?? 0) + 1;
    }
    return out;
  }, [threads, lanes]);

  return useMemo(() => ({ columns, now, progress, lanes, threads, changes, counts }), [columns, now, progress, lanes, threads, changes, counts]);
}
