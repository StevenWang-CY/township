import type {
  SimulationEvent,
  AgentState,
  Conversation,
  DistrictSummary,
  WeatherKind,
  ElectionResultEvent,
  ElectionTally,
  RunPlanEntry,
} from "../types/messages";
import {
  attributeOpinion,
  PENDING_LIMIT,
  type InfluenceEdge,
  type OpinionPoint,
  type PendingCauses,
} from "../lib/attribution";
import { clockTime, dayOrdinal, normalizeWeekday, totalDaysOf, type CalendarState } from "../lib/calendar";
import { goesOn } from "../lib/run";

/** Raw per-town phase signals for the current round. The scene decides what
 *  they mean against the scenario's round plan (see TownView.resolvePhase);
 *  the reducer only records which triggers fired. */
export interface RoundSignals {
  round: number;
  /** A resident spoke this round (converse phase under way). */
  converse: boolean;
  /** The round's news landed (news_injected for the round, or a reaction). */
  news: boolean;
  /** An opinion event landed this round. */
  opinion: boolean;
  /** round_ended arrived. */
  ended: boolean;
}

export interface Headline {
  round: number;
  headline: string;
  description: string;
  /** The towns it reached; none named is all of them. */
  towns: readonly string[];
}

function signalRound(
  state: WsState,
  town: string | undefined,
  key: "converse" | "news" | "opinion" | "ended",
): Record<string, RoundSignals> {
  if (!town) return state.roundSignals;
  const sig = state.roundSignals[town] ?? { round: state.currentRound, converse: false, news: false, opinion: false, ended: false };
  if (sig[key]) return state.roundSignals;
  return { ...state.roundSignals, [town]: { ...sig, [key]: true } };
}

/* ── State ──────────────────────────────────────────────────── */
//
// The reducer, initial state, and their types are exported so the zero-backend
// demo player (src/hooks/useDemoFeed.ts) can replay a recorded event stream
// through EXACTLY the same state machine the live WebSocket uses. Keep the
// reducer pure: seeking in the demo player re-reduces an event prefix from
// initialState synchronously.

export interface WsState {
  connected: boolean;
  agents: Record<string, AgentState>;
  /** Scenario roster known to the transport even before its first event is
   *  applied. Live mode fills this from simulation_started; replay mode primes
   *  it from the finite feed without advancing the playhead. */
  agentRoster: Record<string, AgentState>;
  conversations: Conversation[];
  /** Bounded live event window, or the complete applied prefix in replay mode. */
  events: SimulationEvent[];
  /** Absolute number of transport events applied to this state. Unlike
   *  `events.length`, this remains meaningful after the live window trims and
   *  may move backward when a replay seeks. */
  eventCursor: number;
  /** Absolute cursor represented by `events[0]`. Consumers can translate an
   *  absolute cursor into the bounded array without guessing about trims. */
  eventHistoryStart: number;
  /** Last precise coordinates supplied for each resident by agent_moved.
   *  This is reducer-owned playback state, not an addition to the wire DTO. */
  agentPositions: Record<string, { location: string; x?: number; y?: number; town?: string }>;
  /** Additive (Community II): the town each resident is in right now — home
   *  until an agent_moved says otherwise (commuters, event visitors). */
  agentTowns: Record<string, string>;
  currentRound: number;
  totalRounds: number;
  simulationRunning: boolean;
  worldClock: { hour: number; minute: number };
  weather: WeatherKind;
  /** Per-town phase triggers for the town's current round. */
  roundSignals: Record<string, RoundSignals>;
  /** Every headline injected so far, in order, deduped by round + text. */
  headlines: Headline[];
  /** The district summary once the run has ended. */
  finalSummary: DistrictSummary | null;
  /** Ballots cast this run, by resident (option null = abstained). */
  ballots: Record<string, { option: string | null; confidence: number; reason: string; round: number }>;
  /** Where the campaign calendar stands (null for the quick plan and for
   *  recordings made before the calendar existed). */
  calendar: CalendarState | null;
  /** The run's own plan from simulation_started (empty for old recordings). */
  runPlan: RunPlanEntry[];
  /** Which run this is, when the server says so. */
  runId: string | null;
  /** The district roll-up once the count is in (election night). */
  electionResult: ElectionResultEvent | null;
  /** Each town's count as it reports, keyed by town id. */
  townResults: Record<string, ElectionTally>;
  /** Additive (Evolution): each resident's opinion trajectory, oldest first,
   *  every point carrying its cause (engine citations or derived here). */
  opinionHistory: Record<string, OpinionPoint[]>;
  /** Who moved whom: one edge per cited influence with a source (live cap). */
  influenceEdges: InfluenceEdge[];
  /** What each resident heard since their last opinion — attribution fodder,
   *  flushed on their next opinion_changed. */
  pendingCauses: Record<string, PendingCauses>;
}

export const initialState: WsState = {
  connected: false,
  agents: {},
  agentRoster: {},
  conversations: [],
  events: [],
  eventCursor: 0,
  eventHistoryStart: 0,
  agentPositions: {},
  agentTowns: {},
  currentRound: 0,
  totalRounds: 0,
  simulationRunning: false,
  worldClock: { hour: 8, minute: 0 },
  weather: "clear",
  roundSignals: {},
  headlines: [],
  finalSummary: null,
  ballots: {},
  calendar: null,
  runPlan: [],
  runId: null,
  electionResult: null,
  townResults: {},
  opinionHistory: {},
  influenceEdges: [],
  pendingCauses: {},
};

/* ── Reducer ────────────────────────────────────────────────── */

export type WsAction =
  | { type: "CONNECTED" }
  | { type: "DISCONNECTED" }
  | { type: "EVENT"; payload: SimulationEvent };

/** A live run is remembered whole: the longest campaign is some eleven
 *  thousand events, and each new run starts the book again. The ceilings are
 *  for a server that never stops talking. A staged replay is finite already
 *  and uses the same reducer with none. */
export const LIVE_EVENT_HISTORY_LIMIT = 20_000;
const LIVE_CONVERSATION_HISTORY_LIMIT = 4_000;
export const LIVE_INFLUENCE_EDGE_LIMIT = 4_000;

function withPending(
  pending: Record<string, PendingCauses>,
  agentId: string,
  patch: (p: PendingCauses) => PendingCauses,
): Record<string, PendingCauses> {
  const cur = pending[agentId] ?? { conversations: [], news: [], gossip: [] };
  return { ...pending, [agentId]: patch(cur) };
}

function tail<T>(xs: T[], x: T): T[] {
  return [...xs, x].slice(-PENDING_LIMIT);
}

function reduceWithEventLimit(
  state: WsState,
  action: WsAction,
  eventHistoryLimit: number,
): WsState {
  switch (action.type) {
    case "CONNECTED":
      return { ...state, connected: true };
    case "DISCONNECTED":
      return { ...state, connected: false };
    case "EVENT": {
      const evt = action.payload;
      const eventCursor = state.eventCursor + 1;
      const appendedEvents = [...state.events, evt];
      const newEvents = Number.isFinite(eventHistoryLimit)
        ? appendedEvents.slice(-eventHistoryLimit)
        : appendedEvents;
      const base: WsState = {
        ...state,
        events: newEvents,
        eventCursor,
        eventHistoryStart: eventCursor - newEvents.length,
      };

      switch (evt.type) {
        case "simulation_started": {
          const agentsMap: Record<string, AgentState> = {};
          for (const a of evt.agents) agentsMap[a.id] = a;
          const agentTowns: Record<string, string> = {};
          for (const a of evt.agents) agentTowns[a.id] = a.town;
          if (goesOn(evt, state.runId)) {
            return {
              ...base, agents: agentsMap, agentRoster: agentsMap, agentTowns, agentPositions: {},
              runPlan: evt.plan?.length ? evt.plan : state.runPlan, simulationRunning: true, finalSummary: null,
            };
          }
          return {
            ...base,
            agents: agentsMap,
            agentRoster: agentsMap,
            conversations: [],
            events: [evt],
            eventHistoryStart: eventCursor - 1,
            agentPositions: {},
            agentTowns,
            opinionHistory: {},
            influenceEdges: [],
            pendingCauses: {},
            currentRound: 0,
            totalRounds: 0,
            simulationRunning: true,
            // The hour the plan opens on, before anybody has said what time it is.
            worldClock: clockTime(evt.plan?.[0]?.clock) ?? initialState.worldClock,
            weather: initialState.weather,
            roundSignals: {},
            headlines: [],
            finalSummary: null,
            ballots: {},
            // The calendar starts blank; the first round_started fills it.
            // A run that carries no plan (older recordings) keeps none.
            calendar: null,
            runPlan: Array.isArray(evt.plan) ? evt.plan : [],
            runId: evt.run_id ?? null,
            electionResult: null,
            townResults: {},
          };
        }

        case "simulation_ended": {
          // The decide phase emits no event of its own in older recordings:
          // by the end of the run every resident has cast their ballot.
          const agents: Record<string, AgentState> = {};
          for (const [id, a] of Object.entries(state.agents)) agents[id] = { ...a, decided: true };
          return { ...base, agents, simulationRunning: false, finalSummary: evt.summary ?? null };
        }

        case "round_started": {
          // The campaign calendar rides on round_started; a round without a
          // day (the quick plan, every older recording) leaves it untouched.
          const calendar: CalendarState | null = typeof evt.day === "number"
            ? {
              day: evt.day,
              dayIndex: dayOrdinal(state.runPlan, evt.day),
              date: evt.date ?? state.calendar?.date ?? null,
              weekday: normalizeWeekday(evt.weekday) ?? state.calendar?.weekday ?? null,
              beat: evt.beat ?? null,
              label: evt.label ?? null,
              totalDays: totalDaysOf(state.runPlan) ?? state.calendar?.totalDays ?? null,
              preset: evt.preset ?? state.calendar?.preset ?? null,
            }
            : state.calendar;
          return {
            ...base,
            currentRound: evt.round,
            totalRounds: evt.total_rounds,
            calendar,
            roundSignals: evt.town
              ? {
                ...state.roundSignals,
                [evt.town]: { round: evt.round, converse: false, news: false, opinion: false, ended: false },
              }
              : state.roundSignals,
          };
        }

        case "round_ended": {
          let agents = state.agents;
          if (evt.decided_agent_ids && evt.decided_agent_ids.length > 0) {
            agents = { ...state.agents };
            for (const id of evt.decided_agent_ids) {
              if (agents[id]) agents[id] = { ...agents[id], decided: true };
            }
          }
          return { ...base, agents, roundSignals: signalRound(state, evt.town, "ended") };
        }

        case "agent_moved": {
          // `town` is where the move happens — a commuter's host town for the
          // beat — so the presence table follows it; positions remember it
          // too, so a scene never seats someone on another town's coordinates.
          const position = {
            location: evt.to_location,
            x: evt.x ?? undefined,
            y: evt.y ?? undefined,
            town: evt.town,
          };
          const agentTowns = { ...state.agentTowns, [evt.agent_id]: evt.town };
          const agentPositions = { ...state.agentPositions, [evt.agent_id]: position };
          if (!state.agents[evt.agent_id]) return { ...base, agentPositions, agentTowns };
          return {
            ...base,
            agents: {
              ...state.agents,
              [evt.agent_id]: {
                ...state.agents[evt.agent_id],
                location: evt.to_location,
                activity: "walking",
              },
            },
            agentPositions,
            agentTowns,
          };
        }
        case "opinion_changed": {
          const known = state.agents[evt.agent_id];
          // Engine citations pass through; the flagship replay's changes are
          // attributed from what the resident heard since their last opinion.
          const attribution = attributeOpinion(
            evt,
            state.pendingCauses[evt.agent_id],
            (id) => state.agents[id]?.opinion?.candidate,
          );
          const point: OpinionPoint = {
            round: evt.round ?? evt.new_opinion?.round_number ?? state.currentRound,
            day: state.calendar?.day ?? null,
            from: evt.old_opinion?.candidate ?? null,
            candidate: evt.new_opinion.candidate,
            confidence: evt.new_opinion.confidence,
            trigger: attribution.trigger,
            influences: attribution.influences,
            reason: attribution.reason,
            eventCursor,
            derived: attribution.derived,
          };
          const opinionHistory = {
            ...state.opinionHistory,
            [evt.agent_id]: [...(state.opinionHistory[evt.agent_id] ?? []), point],
          };
          const newEdges: InfluenceEdge[] = attribution.influences
            .filter((inf) => inf.kind !== "seed" && inf.kind !== "persona")
            .map((inf) => ({
              ref: inf.ref,
              kind: inf.kind,
              from: inf.agent_id ?? null,
              to: evt.agent_id,
              direction: inf.direction,
              weight: inf.weight,
              round: point.round,
              day: point.day,
              note: inf.note,
            }));
          const edgeLimit = Number.isFinite(eventHistoryLimit)
            ? LIVE_INFLUENCE_EDGE_LIMIT
            : Number.POSITIVE_INFINITY;
          const influenceEdges = newEdges.length > 0
            ? [...state.influenceEdges, ...newEdges].slice(-edgeLimit)
            : state.influenceEdges;
          let pendingCauses = state.pendingCauses;
          if (pendingCauses[evt.agent_id]) {
            pendingCauses = { ...pendingCauses };
            delete pendingCauses[evt.agent_id];
          }
          if (!known) return { ...base, opinionHistory, influenceEdges, pendingCauses };
          return {
            ...base,
            agents: {
              ...state.agents,
              [evt.agent_id]: { ...known, opinion: evt.new_opinion },
            },
            roundSignals: signalRound(state, evt.town, "opinion"),
            opinionHistory,
            influenceEdges,
            pendingCauses,
          };
        }

        case "agent_speech": {
          // Reducers stay side-effect free. The app-level incremental event
          // consumer mirrors newly-arrived speech into the aria-live region.
          if (!state.agents[evt.agent_id]) return base;
          const prev = state.agents[evt.agent_id];
          const next: AgentState = {
            ...prev,
            gesture: evt.gesture ?? prev.gesture,
            gesture_at: evt.gesture ? new Date().toISOString() : prev.gesture_at,
          };
          return {
            ...base,
            agents: { ...state.agents, [evt.agent_id]: next },
            roundSignals: signalRound(state, evt.town, "converse"),
          };
        }

        case "conversation_started": {
          const conv = evt.conversation;
          const agents = { ...state.agents };
          for (const pid of conv.participants) {
            if (agents[pid]) {
              agents[pid] = { ...agents[pid], activity: "talking" };
            }
          }
          // Everybody there, listeners too, heard the two who did the talking:
          // attribution fodder for their next opinion.
          let pendingCauses = state.pendingCauses;
          for (const id of conv.participants) {
            conv.participants.slice(0, 2).forEach((partnerId, i) => {
              if (partnerId === id) return;
              pendingCauses = withPending(pendingCauses, id, (p) => ({
                ...p,
                conversations: tail(p.conversations, {
                  id: conv.id, partnerId, partnerName: conv.participant_names[i] ?? partnerId, topic: conv.topic, round: conv.round ?? null,
                }),
              }));
            });
          }
          return {
            ...base,
            conversations: Number.isFinite(eventHistoryLimit)
              ? [...state.conversations, conv].slice(-LIVE_CONVERSATION_HISTORY_LIMIT)
              : [...state.conversations, conv],
            agents,
            pendingCauses,
          };
        }

        case "conversation_ended": {
          const conv = state.conversations.find((c) => c.id === evt.conversation_id);
          const convs = state.conversations.map((c) =>
            c.id === evt.conversation_id ? { ...c, summary: evt.summary } : c
          );
          const agents = { ...state.agents };
          if (conv) {
            for (const pid of conv.participants) {
              if (agents[pid] && agents[pid].activity === "talking") {
                agents[pid] = { ...agents[pid], activity: "idle" };
              }
            }
          }
          return { ...base, conversations: convs, agents };
        }

        case "world_clock_tick": {
          // A tick may carry the day it belongs to; it never creates a
          // calendar on its own (round_started owns that).
          const calendar = state.calendar && (typeof evt.day === "number" || typeof evt.date === "string")
            ? {
              ...state.calendar,
              day: typeof evt.day === "number" ? evt.day : state.calendar.day,
              dayIndex: typeof evt.day === "number" ? dayOrdinal(state.runPlan, evt.day) : state.calendar.dayIndex,
              date: typeof evt.date === "string" ? evt.date : state.calendar.date,
            }
            : state.calendar;
          return {
            ...base,
            worldClock: { hour: evt.hour, minute: evt.minute },
            calendar,
          };
        }

        case "weather_changed":
          return { ...base, weather: evt.weather };

        case "relationship_update": {
          // Legacy recordings may contain this event. Never merge it into
          // viewer state: relationship data is now capability-protected and
          // updated only from the initiating browser's HTTP response.
          return base;
        }

        case "news_reaction": {
          const r = evt.reaction;
          const mood: AgentState["mood"] = r.emotional_response === "hopeful"
            ? "positive"
            : r.emotional_response === "angry" || r.emotional_response === "anxious"
              ? "negative"
              : "neutral";
          const agents = state.agents[r.agent_id]
            ? { ...state.agents, [r.agent_id]: { ...state.agents[r.agent_id], mood } }
            : state.agents;
          return {
            ...base,
            agents,
            roundSignals: signalRound(state, r.town, "news"),
          };
        }

        case "ballot_cast": {
          return {
            ...base,
            ballots: {
              ...state.ballots,
              [evt.agent_id]: { option: evt.option, confidence: evt.confidence, reason: evt.reason, round: evt.round },
            },
          };
        }

        case "election_result": {
          // Each town reports its count on the results beat; the district
          // roll-up (town null) arrives once, after them all. Both carry
          // per_town, so the map is complete whichever lands first.
          const townResults = { ...state.townResults };
          for (const [town, tally] of Object.entries(evt.per_town ?? {})) {
            if (tally && typeof tally === "object") townResults[town] = tally;
          }
          return {
            ...base,
            townResults,
            electionResult: evt.town == null ? evt : state.electionResult,
          };
        }

        case "cross_town_gossip": {
          // The receiver heard it: attribution fodder for their next opinion.
          const pendingCauses = withPending(state.pendingCauses, evt.to_agent, (p) => ({
            ...p,
            gossip: tail(p.gossip, {
              id: `${evt.from_agent}-${eventCursor}`,
              fromId: evt.from_agent,
              fromName: state.agents[evt.from_agent]?.name,
              fromTown: evt.from_town,
              message: evt.message,
            }),
          }));
          return { ...base, pendingCauses };
        }

        case "god_view_injection":
          return base;

        case "news_injected": {
          // Each town is told in its own time; it is one headline all the same.
          const known = state.headlines.find((h) => h.round === evt.round && h.headline === evt.headline);
          const reached = known && (known.towns.length === 0 || !evt.towns?.length) ? [] : [...new Set([...(known?.towns ?? []), ...(evt.towns ?? [])])];
          const headlines = known
            ? state.headlines.map((h) => (h === known ? { ...h, towns: reached } : h))
            : [...state.headlines, { round: evt.round, headline: evt.headline, description: evt.description, towns: reached }];
          // District-level news lands in every town currently on that round.
          const roundSignals = { ...state.roundSignals };
          for (const [town, sig] of Object.entries(roundSignals)) {
            if (sig.round === evt.round && !sig.news) roundSignals[town] = { ...sig, news: true };
          }
          // Everyone present in a listed town (or everyone, district-wide) heard it.
          let pendingCauses = state.pendingCauses;
          const towns = evt.towns ?? [];
          for (const [id, a] of Object.entries(state.agents)) {
            const here = state.agentTowns[id] ?? a.town;
            if (towns.length > 0 && !towns.includes(here)) continue;
            pendingCauses = withPending(pendingCauses, id, (p) => ({
              ...p,
              news: tail(p.news, { id: evt.news_id ?? "", headline: evt.headline, round: evt.round }),
            }));
          }
          return { ...base, headlines, roundSignals, pendingCauses };
        }

        default:
          return base;
      }
    }
    default:
      return state;
  }
}

/** Reducer for the unbounded-duration live socket. */
export function reducer(state: WsState, action: WsAction): WsState {
  return reduceWithEventLimit(state, action, LIVE_EVENT_HISTORY_LIMIT);
}

/** Reducer for a finite staged replay. Keeping its complete applied prefix is
 *  intentional: every page describes the selected playhead. */
export function replayReducer(state: WsState, action: WsAction): WsState {
  return reduceWithEventLimit(state, action, Number.POSITIVE_INFINITY);
}

/* ── The live connection ────────────────────────────────────── */

/** A page is told about new events at most this often. The stage hears
 *  each one as it arrives. */
const PUBLISH_MS = 100;
const RETRY_MS = 3000;
/** A server tells every newcomer the run so far, all in one breath. It is over
 *  when nothing more has come for this long. */
const BREATH_MS = 180;
const LONGEST_BREATH_MS = 6000;

/**
 * LiveFeed — a running simulation, as it happens.
 *
 * One socket and one state for the whole app. It is the live twin of the
 * replay's engine: `state` is exact, `onEvent` is immediate, and `subscribe`
 * is for rendering. What happened before we came is taken in quietly, and
 * announced as a jump to now: nobody acts out a week they missed.
 */
export class LiveFeed {
  state: WsState = initialState;
  private shown: WsState = initialState;
  private socket: WebSocket | null = null;
  private retry: ReturnType<typeof setTimeout> | undefined;
  private pending: ReturnType<typeof setTimeout> | undefined;
  /** Set while the run so far is still coming in. */
  private catching: { since: number; timer: ReturnType<typeof setTimeout> } | null = null;
  private active = false;
  /** This connection has told us of something. */
  private told = false;
  /** The run we asked to be told from its beginning. */
  private askedFor: string | null = null;
  private readonly subscribers = new Set<() => void>();
  private readonly watchers = new Set<(event: SimulationEvent, index: number) => void>();
  private readonly jumpers = new Set<() => void>();

  get = (): WsState => this.shown;

  subscribe = (fn: () => void): (() => void) => {
    this.subscribers.add(fn);
    return () => { this.subscribers.delete(fn); };
  };

  onEvent(fn: (event: SimulationEvent, index: number) => void): () => void {
    this.watchers.add(fn);
    return () => { this.watchers.delete(fn); };
  }

  onJump(fn: () => void): () => void {
    this.jumpers.add(fn);
    return () => { this.jumpers.delete(fn); };
  }

  private apply(action: WsAction): void {
    if (action.type === "EVENT") this.told = true;
    this.state = reducer(this.state, action);
    if (action.type === "EVENT" && this.catching) return this.listen(this.catching.since);
    if (action.type === "EVENT") for (const fn of this.watchers) fn(action.payload, this.state.eventCursor - 1);
    if (action.type !== "EVENT") this.publish();
    else this.pending ??= setTimeout(() => this.publish(), PUBLISH_MS);
  }

  private publish(): void {
    clearTimeout(this.pending);
    this.pending = undefined;
    this.shown = this.state;
    for (const fn of this.subscribers) fn();
  }

  /** Wait for the telling to be over, and then be there. */
  private listen(since = Date.now()): void {
    clearTimeout(this.catching?.timer);
    const wait = Math.min(BREATH_MS, Math.max(0, since + LONGEST_BREATH_MS - Date.now()));
    this.catching = { since, timer: setTimeout(() => {
      this.catching = null;
      // A server with nothing to tell has started afresh: that run is not
      // going on any more. What we saw of it can still be read.
      if (!this.told && this.state.simulationRunning) this.state = { ...this.state, simulationRunning: false };
      for (const fn of this.jumpers) fn();
      this.publish();
    }, wait) };
  }

  /** A run picked up again whose first days we were not here for. The server
   *  knows them, and tells whoever comes in. */
  private missed(event: SimulationEvent): boolean {
    if (event.type !== "simulation_started" || event.resumed_from_day == null || !event.run_id) return false;
    if (goesOn(event, this.state.runId) || event.run_id === this.askedFor) return false;
    this.askedFor = event.run_id;
    return true;
  }

  private deafen(): void {
    clearTimeout(this.catching?.timer);
    this.catching = null;
  }

  open = (): void => {
    this.active = true;
    if (this.socket && this.socket.readyState <= WebSocket.OPEN) return;
    const { protocol, host } = window.location;
    const ws = new WebSocket(`${protocol === "https:" ? "wss:" : "ws:"}//${host}/ws`);
    this.socket = ws;
    ws.onopen = () => {
      if (!this.active || this.socket !== ws) return;
      this.told = false;
      this.apply({ type: "CONNECTED" });
      this.listen();
      if (import.meta.env.DEV) console.log("[Township] WebSocket connected");
    };
    ws.onmessage = (e) => {
      if (!this.active || this.socket !== ws) return;
      let event: SimulationEvent;
      try {
        event = JSON.parse(e.data);
      } catch (err) {
        console.warn("[Township] Failed to parse WS message:", err);
        return;
      }
      if (this.missed(event)) {
        this.socket = null;
        ws.close();
        return this.open();
      }
      this.apply({ type: "EVENT", payload: event });
    };
    ws.onclose = () => {
      if (this.socket !== ws) return;
      this.socket = null;
      this.deafen();
      if (!this.active) return;
      this.apply({ type: "DISCONNECTED" });
      clearTimeout(this.retry);
      this.retry = setTimeout(this.open, RETRY_MS);
    };
    ws.onerror = () => ws.close();
  };

  close = (): void => {
    this.active = false;
    clearTimeout(this.retry);
    clearTimeout(this.pending);
    this.pending = undefined;
    this.deafen();
    const ws = this.socket;
    this.socket = null;
    if (!ws) return;
    ws.onopen = ws.onmessage = ws.onclose = ws.onerror = null;
    ws.close();
  };
}
