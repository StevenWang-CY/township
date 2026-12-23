/**
 * townState — one town's share of everything that is known.
 *
 * The run's state covers a whole district. A scene, a page and a caption each
 * want one town of it: who lives here, who is here today, where they stand,
 * and what the election looks like from this street. Pure functions of the
 * state, so a seek re-derives all of it.
 */
import type { CivicEnv } from "../game/CivicLayer";
import type { Thread } from "../game/town/Threads";
import type { Headline, WsState } from "../hooks/useWebSocket";
import type { AgentState, RunPlanEntry, ScenarioRoundPlanEntry } from "../types/messages";
import { buildCivicEnv } from "./election";

export type Positions = WsState["agentPositions"];

/** A town's own residents: the voices first, then the neighbors. */
export function townsfolk(state: WsState, town: string, roster: AgentState[] = []): AgentState[] {
  const of = (all: AgentState[]) => all.filter((a) => a.town === town);
  let list = of(Object.values(state.agents));
  if (list.length === 0) list = of(Object.values(state.agentRoster));
  if (list.length === 0) list = of(roster);
  const neighbors = list.filter((a) => a.tier === "neighbor");
  return neighbors.length > 0 ? [...list.filter((a) => a.tier !== "neighbor"), ...neighbors] : list;
}

/** Whoever is in town this hour: residents who have not left for the day,
 *  and visitors whose last move brought them here. */
export function peopleHere(state: WsState, town: string, folk = townsfolk(state, town)): AgentState[] {
  const here = folk.filter((a) => (state.agentTowns[a.id] ?? a.town) === town);
  const visitors = Object.values(state.agents).filter((a) => a.town !== town && state.agentTowns[a.id] === town);
  return visitors.length > 0 ? [...here, ...visitors] : here;
}

/** Recorded positions in this town. Another town's never seat anyone here. */
export function positionsHere(state: WsState, town: string): Positions {
  const out: Positions = {};
  for (const [id, pos] of Object.entries(state.agentPositions)) if (!pos.town || pos.town === town) out[id] = pos;
  return out;
}

export interface Heard {
  from: string;
  to: string;
  /** 0..1 as the record weighs it. */
  weight: number;
}

/** Everything on record that one person took from another today. A run
 *  without a calendar is all one day. */
export function heardToday(state: WsState): Heard[] {
  const day = state.calendar?.day ?? null;
  return state.influenceEdges.flatMap((e) => (
    e.from && e.from !== e.to && e.weight > 0 && (day === null || e.day === day) ? [{ from: e.from, to: e.to, weight: e.weight }] : []
  ));
}

/** The same, as light: each in the color of whoever spoke. */
export function threadsOf(state: WsState, colorOf: (optionId: string) => string, undecidedId: string): Thread[] {
  return heardToday(state).map((e) => {
    const stance = state.agents[e.from]?.opinion?.candidate;
    return { ...e, color: stance && stance !== undecidedId ? colorOf(stance) : null };
  });
}

export interface ListenedTo {
  id: string;
  /** Whoever took something from them, most of it first. */
  by: string[];
}

/** Who was listened to, and by whom: whoever moved the most people first. */
export function listenedTo(heard: Heard[]): ListenedTo[] {
  const speakers = new Map<string, Map<string, number>>();
  for (const { from, to, weight } of heard) {
    const by = speakers.get(from) ?? new Map<string, number>();
    by.set(to, (by.get(to) ?? 0) + weight);
    speakers.set(from, by);
  }
  const sum = (by: Map<string, number>) => [...by.values()].reduce((a, b) => a + b, 0);
  return [...speakers]
    .sort(([, a], [, b]) => b.size - a.size || sum(b) - sum(a))
    .map(([id, by]) => ({ id, by: [...by].sort((a, b) => b[1] - a[1]).map(([who]) => who) }));
}

/** What the election needs to know about the scenario. */
export interface ElectionFrame {
  undecidedId: string;
  /** Option id to its label. */
  labels: Record<string, string>;
  roundPlan: ScenarioRoundPlanEntry[];
  totalRounds: number;
}

/** The plan in force: a campaign run carries its own. */
export function planOf(state: WsState, frame: ElectionFrame): RunPlanEntry[] {
  return state.runPlan.length > 0 ? state.runPlan : frame.roundPlan;
}

/** The headlines that reached this town, in order. */
export const headlinesIn = (state: WsState, town: string): Headline[] =>
  state.headlines.filter((h) => h.towns.length === 0 || h.towns.includes(town));

/** The election as this town lives it: its phase, its signs, its count. */
export function townEnv(state: WsState, town: string, frame: ElectionFrame, folk = townsfolk(state, town)): CivicEnv {
  return buildCivicEnv({
    plan: planOf(state, frame),
    townId: town,
    currentRound: state.currentRound,
    totalRounds: state.totalRounds || frame.totalRounds,
    signals: state.roundSignals[town],
    headlines: headlinesIn(state, town).map((h) => h.headline),
    agents: folk,
    undecidedId: frame.undecidedId,
    finalSummary: state.finalSummary,
    labels: frame.labels,
    voting: folk.some((a) => state.ballots[a.id]?.round === state.currentRound),
    townResult: state.townResults[town] ?? null,
    electionResult: state.electionResult,
  });
}
