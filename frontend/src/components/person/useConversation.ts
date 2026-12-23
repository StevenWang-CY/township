/**
 * useConversation — one visitor, one resident, taking turns.
 *
 * The visitor asks and waits, or lets their character do the asking. Either
 * way only one question is ever in the air; closing the conversation takes it
 * back, and nothing that arrives late is ever said. What was said is kept for
 * the session, apart for each resident, player and scenario.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { useScenario } from "../../hooks/useScenario";
import { useUserProfile, type UserProfile } from "../../context/UserProfileContext";
import { publishPrivateRelationshipUpdate, useRelationships } from "../../hooks/useRelationships";
import { playerCapabilityHeaders, registerPlayerCapability } from "../../lib/playerCapability";
import { sound } from "../../lib/sound";
import type { DisplayName } from "../../lib/story/names";
import type { ChatMessage, Relationship } from "../../types/messages";
import { feelingLine } from "./meetingWords";
import { pause, within } from "./within";

/** Why nobody answered. */
export type Failure = "late" | "model" | "nobody" | "server";

/** Turns a character takes for the visitor before leaving them to it. */
const TURNS = 5;
/** Lines of the talk the resident is reminded of, and how much of any one of
 *  them the server takes: a model may have gone on for longer. */
const REMEMBERED = 12;
const LINE_MAX = 4000;

const said = new Map<string, ChatMessage[]>();
let lastId = 0;
const line = (role: ChatMessage["role"], content: string, agent_id?: string): ChatMessage =>
  ({ id: `${role}-${++lastId}`, role, content, timestamp: new Date().toISOString(), agent_id });

class Unanswered extends Error {
  constructor(readonly why: Failure) { super(why); }
}

interface Reply {
  response?: string;
  user_message?: string;
  agent_response?: string;
  should_end?: boolean;
  trust?: number;
  relationship?: Relationship | null;
}

async function post(path: string, body: object, playerId: string | undefined, life: AbortSignal): Promise<Reply> {
  const patience = within(life);
  try {
    // Trust is private to this browser; the server has to know it is us.
    if (playerId && !await registerPlayerCapability(playerId, patience.signal)) throw new Unanswered("server");
    patience.signal.throwIfAborted();
    const res = await fetch(path, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...playerCapabilityHeaders() },
      body: JSON.stringify(playerId ? { ...body, user_id: playerId } : body),
      signal: patience.signal,
    });
    if (!res.ok) throw new Unanswered(res.status === 503 ? "model" : res.status === 404 ? "nobody" : "server");
    return await res.json() as Reply;
  } catch (err) {
    life.throwIfAborted();
    if (patience.late()) throw new Unanswered("late");
    throw err instanceof Unanswered ? err : new Unanswered("server");
  } finally {
    patience.over();
  }
}

/** Who the visitor says they are, for the resident to go by. */
const introduction = (p: UserProfile) => ({
  name: p.name, town: p.town, political_leaning: p.politicalLeaning, top_concerns: p.topConcerns,
});

export interface Conversation {
  lines: ChatMessage[];
  /** Whose words we are waiting for. */
  waiting: "them" | "you" | null;
  failure: Failure | null;
  /** The visitor's character is doing the talking. */
  auto: boolean;
  /** A talk the character had has come to its end. */
  over: boolean;
  trust: number;
  /** Say something. Returns false if it could not be said now. */
  say: (text: string) => boolean;
  /** After a silence, ask the same thing once more. */
  again: () => void;
  /** Hand the talking to the character, or take it back. */
  setAuto: (on: boolean) => void;
}

export function useConversation(agentId: string, who: DisplayName, onSaid?: (agentId: string, lines: ChatMessage[]) => void): Conversation {
  const { profile, chatMode, setChatMode } = useUserProfile();
  const { scenario } = useScenario();
  const { trustFor } = useRelationships(profile?.playerId);
  const playerId = profile?.playerId;
  const key = JSON.stringify([scenario.id, playerId ?? "guest", agentId]);
  const auto = chatMode === "auto" && profile !== null;

  const [lines, setLines] = useState<ChatMessage[]>(() => said.get(key) ?? []);
  const [waiting, setWaiting] = useState<Conversation["waiting"]>(null);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [over, setOver] = useState(false);
  const [run, setRun] = useState(0);
  const [told, setTold] = useState<number | null>(null);
  const trust = told ?? trustFor(agentId);

  const life = useRef(new AbortController());
  const busy = useRef(false);
  const latest = useRef({ lines, trust, who, profile });
  useEffect(() => { latest.current = { lines, trust, who, profile }; });

  useEffect(() => {
    // Development mode mounts everything twice.
    if (life.current.signal.aborted) life.current = new AbortController();
    return () => { life.current.abort(); busy.current = false; };
  }, []);

  /** What was already said before this visit is not said again to the journal. */
  const earlier = useRef(lines.length);
  useEffect(() => {
    said.set(key, lines);
    onSaid?.(agentId, lines.slice(earlier.current));
  }, [key, lines, agentId, onSaid]);

  const add = useCallback((...more: ChatMessage[]) => setLines((all) => [...all, ...more]), []);

  /** Their answer, and what it did between the two of you. */
  const hear = useCallback((text: string, data: Reply) => {
    const { trust: before, who: them } = latest.current;
    const answer = [line("agent", text, agentId)];
    if (typeof data.trust === "number") {
      const feeling = feelingLine(before, data.trust, them);
      if (feeling) answer.push(line("system", feeling));
      setTold(data.trust);
    }
    if (playerId && typeof data.relationship?.trust === "number") publishPrivateRelationshipUpdate(playerId, agentId, data.relationship);
    add(...answer);
  }, [add, agentId, playerId]);

  /** Put a question to them, after what has been said so far. */
  const ask = useCallback(async (text: string, before: readonly ChatMessage[]) => {
    if (busy.current) return;
    busy.current = true;
    const { signal } = life.current;
    setFailure(null);
    setWaiting("them");
    try {
      const { profile: you } = latest.current;
      const data = await post(`/api/chat/${encodeURIComponent(agentId)}`, {
        message: text,
        conversation_history: before.filter((l) => l.role !== "system").slice(-REMEMBERED).map(({ role, content }) => ({ role, content: content.slice(0, LINE_MAX) })),
        ...(you && { user_profile: introduction(you) }),
      }, playerId, signal);
      signal.throwIfAborted();
      hear(data.response || "…", data);
    } catch (err) {
      if (signal.aborted) return;
      setFailure(err instanceof Unanswered ? err.why : "server");
    }
    busy.current = false;
    setWaiting(null);
  }, [agentId, playerId, hear]);

  const say = useCallback((text: string) => {
    const words = text.trim();
    if (!words || busy.current || life.current.signal.aborted) return false;
    void ask(words, latest.current.lines);
    add(line("user", words));
    sound.cue("pen");
    return true;
  }, [ask, add]);

  /* ── The character talks ──────────────────────────────────── */

  useEffect(() => {
    if (!auto) return;
    const mine = new AbortController();
    const { signal } = mine;
    const talk = async () => {
      const { profile: you } = latest.current;
      if (!you) return;
      const history: Array<{ role: string; content: string }> = [];
      setFailure(null);
      setOver(false);
      try {
        for (let turn = 0; turn < TURNS; turn++) {
          setWaiting("you");
          if (turn > 0) await pause(600, signal);
          const data = await post(`/api/chat/auto/${encodeURIComponent(agentId)}`, {
            user_profile: { ...introduction(you), personality: you.personality },
            conversation_history: history.map(({ role, content }) => ({ role, content: content.slice(0, LINE_MAX) })),
          }, playerId, signal);
          signal.throwIfAborted();
          const asked = data.user_message || scenario.question;
          const answered = data.agent_response || "…";
          add(line("user", asked));
          setWaiting("them");
          // Long enough to read the question before it is answered.
          await pause(350, signal);
          hear(answered, data);
          history.push({ role: "user", content: asked }, { role: "agent", content: answered });
          if (data.should_end) break;
        }
        setOver(true);
      } catch (err) {
        if (!signal.aborted) setFailure(err instanceof Unanswered ? err.why : "server");
      }
      if (!signal.aborted) setWaiting(null);
    };
    // A tick later, so a mount that is undone at once has asked for nothing.
    const start = window.setTimeout(() => void talk(), 0);
    return () => {
      window.clearTimeout(start);
      mine.abort();
      setWaiting(null);
    };
  }, [auto, run, agentId, playerId, scenario.question, add, hear]);

  const again = useCallback(() => {
    if (auto) return setRun((n) => n + 1);
    const all = latest.current.lines;
    const at = all.map((l) => l.role).lastIndexOf("user");
    if (at >= 0) void ask(all[at].content, all.slice(0, at));
  }, [auto, ask]);

  const setAuto = useCallback((on: boolean) => setChatMode(on ? "auto" : "manual"), [setChatMode]);

  return { lines, waiting, failure, auto, over, trust, say, again, setAuto };
}
