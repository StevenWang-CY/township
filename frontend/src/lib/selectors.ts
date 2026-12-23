/**
 * Read models over the run's state: what last changed a resident's mind, and
 * every change of mind with all the record keeps about it. Pure functions;
 * whoever shows them does the wording. They hold for a live run in the middle
 * of a day and for recordings made before residents cited their reasons.
 */
import type { WsState } from "../hooks/useWebSocket";
import type { Conversation, SimulationEvent } from "../types/messages";
import { causeText, readCauses, type Cause, type OpinionPoint, type RecordLookup } from "./attribution";
import { displayNames } from "./story/names";

/** What people call them: "Kanti Desai", whatever the record files him under. */
function nameOf(state: WsState): (id: string) => string | undefined {
  return (id) => {
    const a = state.agents[id] ?? state.agentRoster[id];
    return a && displayNames([a])[id].full;
  };
}

function townOf(state: WsState, id: string): string {
  return state.agents[id]?.home_town ?? state.agents[id]?.town ?? state.agentRoster[id]?.town ?? "";
}

// A point never changes once it is recorded, so neither does what is said of it.
const causes = new WeakMap<OpinionPoint, string>();

/** Why a resident last changed their mind ("Changed their mind after
 *  talking with Carlos"), or undefined when they never did. It goes by the
 *  same reading of the record as the ledger does. */
export function lastCauseOf(state: WsState, agentId: string, undecidedId = "undecided"): string | undefined {
  const pts = state.opinionHistory[agentId] ?? [];
  for (let i = pts.length - 1; i >= 0; i--) {
    const p = pts[i];
    const from = p.from ?? (i > 0 ? pts[i - 1].candidate : null);
    if (from === null || from === p.candidate) continue;
    let said = causes.get(p);
    if (!said) {
      const [top] = readCauses({ agentId, from, to: p.candidate, influences: p.influences }, recordOf(state), undecidedId);
      said = p.trigger?.kind === "decision" ? "Changed their mind at the ballot box"
        : `Changed their mind ${causeText(top?.way === "against" ? undefined : top, nameOf(state))}`;
      causes.set(p, said);
    }
    return said;
  }
  return undefined;
}

/* ── Changes of mind, with everything the record keeps about them ── */

export interface MindChange {
  /** The event cursor it applied at: its key, and its place in time. */
  id: number;
  agentId: string;
  town: string;
  round: number | null;
  day: number | null;
  from: string;
  to: string;
  /** They had held this answer before, and come back to it. */
  again: boolean;
  /** How sure they were before, and are now, 0..100. */
  was: number | null;
  sure: number;
  /** Whatever points the way of the change first (see `readCauses`). */
  causes: Cause[];
  /** Where the talk that did it happened, when it was one. */
  place: string | null;
  /** All they said about it, in full where the run still holds it. */
  said: string | null;
  /** What they say would change it again. */
  unless: string | null;
  /** The causes are what they had just heard, not what they cited: this
   *  recording was made before residents gave their reasons. */
  derived: boolean;
}

/** The event that brought the run to `cursor`, if the window still holds it. */
function eventAt(state: WsState, cursor: number): SimulationEvent | undefined {
  return state.events[cursor - 1 - state.eventHistoryStart];
}

/** Talks and headlines by id, indexed only if somebody asks. */
export function recordOf(state: WsState): RecordLookup & { talk: (id: string) => Conversation | undefined } {
  let talks: Map<string, Conversation> | null = null;
  let news: Map<string, string> | null = null;
  const talk = (id: string) => (talks ??= new Map(state.conversations.map((c) => [c.id, c]))).get(id);
  return {
    talk,
    participants: (id) => talk(id)?.participants,
    name: (id) => (state.agents[id] ?? state.agentRoster[id])?.name,
    headline: (id, start) => {
      if (!news) {
        news = new Map();
        for (const e of state.events) if (e.type === "news_injected" && e.news_id) news.set(e.news_id, e.headline);
      }
      return news.get(id) ?? state.headlines.find((h) => start && h.headline.startsWith(start))?.headline ?? (start || null);
    },
  };
}

// The same goes for the whole account of it.
const accounts = new WeakMap<OpinionPoint, MindChange>();

/** Every change of mind so far, oldest first. The same change is the same
 *  object from one call to the next, so a memoised row can stand still. */
export function mindChanges(state: WsState, undecidedId = "undecided"): MindChange[] {
  const out: MindChange[] = [];
  let record: ReturnType<typeof recordOf> | null = null;
  for (const [agentId, points] of Object.entries(state.opinionHistory)) {
    const held = new Set<string>();
    for (let i = 0; i < points.length; i++) {
      const p = points[i];
      const from = p.from ?? (i > 0 ? points[i - 1].candidate : null);
      if (from === null || from === p.candidate) continue;
      held.add(from);
      let change = accounts.get(p);
      if (!change) {
        record ??= recordOf(state);
        const causes = readCauses({ agentId, from, to: p.candidate, influences: p.influences }, record, undecidedId);
        const talkId = causes[0]?.way !== "against" ? causes[0]?.talkId : null;
        const evt = eventAt(state, p.eventCursor);
        const opinion = evt?.type === "opinion_changed" && evt.agent_id === agentId ? evt : null;
        change = {
          id: p.eventCursor,
          agentId,
          town: townOf(state, agentId),
          round: p.round,
          day: p.day,
          from,
          to: p.candidate,
          again: held.has(p.candidate),
          was: opinion?.old_opinion?.confidence ?? (i > 0 ? points[i - 1].confidence : null),
          sure: p.confidence,
          causes,
          place: (talkId && record.talk(talkId)?.location) || null,
          said: opinion?.new_opinion.reasoning?.trim() || p.reason,
          unless: opinion?.new_opinion.dealbreaker?.trim() || null,
          derived: p.derived,
        };
        accounts.set(p, change);
      }
      out.push(change);
    }
  }
  return out.sort((a, b) => a.id - b.id);
}
