/**
 * Why a resident changed their mind.
 *
 * New recordings and live runs carry the engine's own citations on every
 * opinion_changed (Model II: `trigger`, `influences`, `reason`). The flagship
 * one-day Sonnet replay predates them, so the reducer keeps a small ledger of
 * what each resident was exposed to since their last opinion — conversations,
 * headlines, gossip — and this module turns that ledger into the same shape:
 * a trigger, a ranked list of influences, and a one-line reason. Pure; the
 * reducer feeds it, selectors and components read it.
 */
import type { InfluenceRef, OpinionChangedEvent, OpinionTrigger } from "../types/messages";
import { theEvent } from "./calendar";

export interface PendingConversation {
  id: string;
  partnerId: string;
  partnerName: string;
  topic: string;
  round: number | null;
}
export interface PendingNews {
  id: string;
  headline: string;
  round: number;
}
export interface PendingGossip {
  id: string;
  fromId: string;
  fromName?: string;
  fromTown: string;
  message: string;
}
/** What a resident heard since their last opinion — flushed on the next one. */
export interface PendingCauses {
  conversations: PendingConversation[];
  news: PendingNews[];
  gossip: PendingGossip[];
}

/** Per list, per resident: a live run can talk for hours between opinions. */
export const PENDING_LIMIT = 12;
/** At most this many citations survive on one change of mind. */
export const MAX_INFLUENCES = 6;

/** One point on a resident's trajectory (reducer-owned playback state). */
export interface OpinionPoint {
  round: number | null;
  day: number | null;
  /** The stance the event said they held before (null on a first opinion). */
  from: string | null;
  candidate: string;
  confidence: number;
  trigger: OpinionTrigger | null;
  influences: InfluenceRef[];
  reason: string | null;
  /** Absolute event cursor right after the change applied. */
  eventCursor: number;
  /** True when the citations were derived here rather than carried by the event. */
  derived: boolean;
}

/** Who moved whom: one edge per cited influence with a source. */
export interface InfluenceEdge {
  ref: string;
  kind: InfluenceRef["kind"];
  /** The resident (or null for a headline / an event) the push came from. */
  from: string | null;
  to: string;
  direction: InfluenceRef["direction"];
  weight: number;
  round: number | null;
  day: number | null;
  note?: string;
}

export interface Attribution {
  trigger: OpinionTrigger | null;
  influences: InfluenceRef[];
  reason: string | null;
  derived: boolean;
}

const STOPWORDS = new Set([
  "that", "this", "with", "from", "have", "about", "their", "there", "would", "could",
  "should", "which", "while", "where", "when", "what", "were", "been", "they", "them",
  "than", "then", "into", "over", "under", "after", "before", "because", "still", "just",
  "more", "most", "very", "much", "also", "only", "some", "such", "even", "ever",
]);

/** Content words (4+ letters, lowercased) — the overlap test for headlines. */
export function tokens(text: string): Set<string> {
  const out = new Set<string>();
  for (const raw of (text || "").toLowerCase().split(/[^a-z0-9']+/)) {
    const w = raw.replace(/'s$/, "");
    if (w.length >= 4 && !STOPWORDS.has(w)) out.add(w);
  }
  return out;
}

/** Shared content words, where "climbing" meets "climb" and "expiring"
 *  meets "expire": equal, or one a prefix of the other with 5+ letters in common. */
export function overlapCount(a: Set<string>, b: Set<string>): number {
  let n = 0;
  for (const x of a) {
    for (const y of b) {
      let cp = 0;
      while (cp < x.length && cp < y.length && x[cp] === y[cp]) cp++;
      const shorter = Math.min(x.length, y.length);
      if (x === y || cp >= 5 || (cp >= 4 && cp >= shorter - 1)) {
        n++;
        break;
      }
    }
  }
  return n;
}

/** The first sentence of a reasoning string, clipped at a word boundary. */
export function firstSentence(text: string | null | undefined, max = 160): string | null {
  const t = (text || "").trim();
  if (!t) return null;
  const m = t.match(/^(.+?[.!?])(\s|$)/);
  let s = (m ? m[1] : t).trim();
  if (s.length > max) {
    const cut = s.slice(0, max - 1);
    const space = cut.lastIndexOf(" ");
    s = (space > max / 2 ? cut.slice(0, space) : cut).replace(/[,:;\s]+$/, "") + "…";
  }
  return s;
}

/** "news:<id>" from the event's id, else a slug of the headline. */
export function newsRef(id: string | null | undefined, headline: string): string {
  if (id) return `news:${id}`;
  const slug = headline.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40);
  return `news:${slug || "headline"}`;
}

function triggerFor(top: InfluenceRef | undefined, pending: PendingCauses | undefined): OpinionTrigger {
  if (!top) return { kind: "reflection" };
  switch (top.kind) {
    case "conversation": {
      const conv = pending?.conversations.find((c) => `conv:${c.id}` === top.ref);
      return {
        kind: "conversation",
        conversation_id: conv?.id ?? top.ref.replace(/^conv:/, ""),
        partner_ids: top.agent_id ? [top.agent_id] : [],
      };
    }
    case "news": {
      const item = pending?.news.find((n) => newsRef(n.id, n.headline) === top.ref);
      return { kind: "news", news_id: item?.id ?? top.ref.replace(/^news:/, ""), headline: item?.headline ?? top.note ?? null };
    }
    case "gossip":
      return { kind: "gossip", partner_ids: top.agent_id ? [top.agent_id] : [] };
    default:
      return { kind: "reflection" };
  }
}

/**
 * Attribute one change of mind. Engine citations pass through untouched;
 * otherwise the ledger of what the resident heard is scored: a partner who
 * holds the new stance 0.6 (else 0.3), a headline whose words show up in the
 * reasoning 0.4 (else 0.2), gossip 0.3. The trigger is the top scorer; the
 * reason is the first sentence of the resident's own reasoning.
 */
export function attributeOpinion(
  evt: OpinionChangedEvent,
  pending: PendingCauses | undefined,
  stanceOf: (agentId: string) => string | undefined,
): Attribution {
  const reason = evt.reason?.trim() || firstSentence(evt.new_opinion?.reasoning);
  if (evt.influences && evt.influences.length > 0) {
    return {
      trigger: evt.trigger ?? triggerFor(evt.influences[0], pending),
      influences: evt.influences.slice(0, MAX_INFLUENCES),
      reason,
      derived: false,
    };
  }
  if (evt.trigger && evt.trigger.kind !== "reflection") {
    return { trigger: evt.trigger, influences: [], reason, derived: false };
  }
  const isSeed = evt.old_opinion == null;
  const newStance = evt.new_opinion?.candidate;
  const reasoningTokens = tokens(evt.new_opinion?.reasoning ?? "");
  const scored: InfluenceRef[] = [];
  for (const c of pending?.conversations ?? []) {
    const partnerStance = stanceOf(c.partnerId);
    const agrees = !!newStance && partnerStance === newStance;
    scored.push({
      kind: "conversation",
      ref: `conv:${c.id}`,
      agent_id: c.partnerId,
      direction: agrees ? "toward" : "away",
      weight: agrees ? 0.6 : 0.3,
      note: c.topic ? `They had talked about ${c.topic}.` : "They had talked.",
    });
  }
  const read = new Set<string>();
  for (const n of pending?.news ?? []) {
    // Each town's round carries the same headline: it is one reason.
    if (read.has(n.headline)) continue;
    read.add(n.headline);
    const overlap = overlapCount(tokens(n.headline), reasoningTokens);
    scored.push({
      kind: "news",
      ref: newsRef(n.id, n.headline),
      direction: "toward",
      weight: overlap >= 2 ? 0.4 : 0.2,
      note: n.headline,
    });
  }
  for (const g of pending?.gossip ?? []) {
    scored.push({
      kind: "gossip",
      ref: `gossip:${g.id}`,
      agent_id: g.fromId,
      direction: "toward",
      weight: 0.3,
      note: "Word had come from another town.",
    });
  }
  scored.sort((a, b) => b.weight - a.weight);
  const influences = scored.slice(0, MAX_INFLUENCES);
  if (influences.length === 0) {
    if (isSeed) {
      return {
        trigger: { kind: "seed" },
        influences: [{ kind: "seed", ref: "seed", direction: "toward", weight: 1 }],
        reason,
        derived: true,
      };
    }
    return { trigger: evt.trigger ?? { kind: "reflection" }, influences: [], reason, derived: true };
  }
  return { trigger: triggerFor(influences[0], pending), influences, reason, derived: true };
}

/** One readable clause for the first of `readCauses`: "after talking with
 *  Carlos about rent". */
export function causeText(cause: Cause | undefined, nameOf: (agentId: string) => string | undefined): string {
  const who = cause?.agentId ? nameOf(cause.agentId) : undefined;
  switch (cause?.kind) {
    case "talk": {
      const topic = /^They had talked about (.+)\.$/.exec(cause.note)?.[1];
      return who ? `after talking with ${who}${topic ? ` about ${topic}` : ""}` : "after a conversation";
    }
    case "news": return cause.headline ? `after reading “${clip(cause.headline, 64)}”` : "after the news";
    case "word": return who ? `after word from ${who}` : "after word from another town";
    case "event":
      if (cause.headline) return `after hearing “${clip(cause.headline, 64)}”`;
      return cause.note ? `after ${theEvent(cause.note)}` : "after what happened in town";
    default: return "after thinking it over";
  }
}

function clip(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max - 1);
  const space = cut.lastIndexOf(" ");
  return (space > max / 2 ? cut.slice(0, space) : cut) + "…";
}

/* ── Reading the record back ─────────────────────────────────────
 * A change of mind cites what stood behind it. The engine files those
 * citations by size of push, not by which way they pushed, and in its own
 * shorthand ("Ana Gómez made the case for roads on upkeep"). `readCauses`
 * turns them into something a page can print without claiming too much: who
 * or what it was, the recorded words, and whether it points the way of the
 * change at all.
 * ─────────────────────────────────────────────────────────────── */

export interface Cause {
  kind: "talk" | "news" | "event" | "word" | "own";
  /** Whoever it came from, when it was somebody. */
  agentId: string | null;
  /** The conversation it happened in, when it was one. */
  talkId: string | null;
  /** The headline, whole, when it was news, or what a visitor said had
   *  happened; and what the run knows the news by. */
  headline: string | null;
  newsId: string | null;
  /** The recorded note, without the name of whoever is beside it anyway. */
  note: string;
  /** Set when the note is the engine's shorthand rather than the resident's
   *  words: the option argued for, and the issue it was argued on. */
  argued: { option: string; issue: string | null } | null;
  /** How much the record credits it, 0..1. */
  weight: number;
  /** `with` the change, `against` it, or `unsure` when the resident cites it
   *  without the record saying which way it pulled. */
  way: "with" | "against" | "unsure";
}

/** What `readCauses` may look up about the run so far. */
export interface RecordLookup {
  participants: (talkId: string) => readonly string[] | undefined;
  /** What the record files somebody under, to leave it out of their note. */
  name?: (agentId: string) => string | undefined;
  /** The whole headline behind a news id; `start` is as much of it as the
   *  note kept, for recordings whose news carries no id. */
  headline: (newsId: string, start: string) => string | null;
}

const CASE = /^.+ made the case for ([\w-]+)(?: on ([\w-]+))?$/;
const PUSH = /^(.+) → ([\w-]+)(?: on ([\w-]+))?$/;

/** A push for a rival, or against the old stance, explains letting go of it;
 *  a push for the old stance does not, though older runs file both alike. Runs
 *  that name the argument say which way it went for the one it moved. */
function wayOf(inf: InfluenceRef, argued: Cause["argued"], from: string | null, letGo: boolean): Cause["way"] {
  const toward = inf.direction === "toward";
  if (inf.argument_id !== undefined) return toward ? "with" : "against";
  if (!argued) return toward !== letGo ? "with" : "unsure";
  if (!letGo) return toward ? "with" : "against";
  return (argued.option === from) === toward ? "with" : "against";
}

/** What a change cites: first whatever points its way, then the rest,
 *  heaviest first within each. */
export function readCauses(
  change: { agentId: string; from: string | null; to: string; influences: readonly InfluenceRef[] },
  record: RecordLookup,
  undecidedId: string,
): Cause[] {
  const letGo = change.to === undecidedId;
  const out = change.influences
    .filter((inf) => inf.kind !== "seed")
    .map((inf): Cause => {
      const filed = (inf.note ?? "").trim();
      const under = inf.agent_id ? record.name?.(inf.agent_id) : undefined;
      // "Vikram Iyer: Medicare for everybody": the page says who.
      const note = under && filed.startsWith(`${under}: `) ? filed.slice(under.length + 2) : filed;
      const id = inf.ref.slice(inf.ref.indexOf(":") + 1);
      const said = CASE.exec(note);
      const pushed = said ? null : PUSH.exec(note);
      const argued = said ? { option: said[1], issue: said[2] ?? null }
        : pushed ? { option: pushed[2], issue: pushed[3] ?? null } : null;
      const talkId = inf.kind === "conversation" ? id : null;
      return {
        kind: inf.kind === "conversation" ? "talk" : inf.kind === "news" ? "news"
          : inf.kind === "gossip" ? "word" : inf.kind === "persona" ? "own" : "event",
        // Older notes leave the speaker out; the conversation knows who it was.
        agentId: inf.agent_id ?? (talkId ? record.participants(talkId)?.find((p) => p !== change.agentId) ?? null : null),
        talkId,
        // The engine clips a headline to fit its note; the news id finds it whole.
        headline: inf.kind === "news" ? record.headline(id, (pushed ? pushed[1] : note).trim()) : inf.kind === "god_view" ? note || null : null,
        newsId: inf.kind === "news" ? id : null,
        note,
        argued,
        weight: inf.weight,
        way: wayOf(inf, argued, change.from, letGo),
      };
    });
  const rank = { with: 0, unsure: 1, against: 2 };
  return out.sort((a, b) => rank[a.way] - rank[b.way] || b.weight - a.weight);
}
