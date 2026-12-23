/**
 * useResidentChat — walking up to somebody and talking.
 *
 * One way in for every kind of asking: from beside them it begins at once,
 * from anywhere else the player walks over first. However a conversation
 * ends (closed, another town, another page) it is written to the journal once,
 * if anything was said.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { useFeed } from "../../context/WebSocketContext";
import { useUserProfile } from "../../context/UserProfileContext";
import { DEMO_MODE } from "../../demo/demoMode";
import type { TownScene } from "../../game/TownScene";
import { playerCapabilityHeaders, registerPlayerCapability } from "../../lib/playerCapability";
import type { AgentState, ChatMessage, Opinion, TownId } from "../../types/messages";

/** A stalled walk must never eat the click. */
const WALK_PATIENCE_MS = 3200;
const TOAST_MS = 5200;

interface Before { id: string; name: string; town: TownId; opinion?: Opinion; trust: number }

export interface ResidentChat {
  /** Who we are talking with. */
  agent: AgentState | null;
  toast: "journal" | "hint" | null;
  dismissToast: () => void;
  begin: (agentId: string, opts?: { here?: boolean }) => void;
  close: () => void;
  onTranscript: (agentId: string, messages: ChatMessage[]) => void;
}

const said = (m: ChatMessage) => m.role === "user" || m.role === "agent";

export function useResidentChat(scene: TownScene | null, town: TownId, lookup: (id: string) => AgentState | undefined, trustFor: (id: string) => number): ResidentChat {
  const feed = useFeed();
  const { profile, markAgentMet } = useUserProfile();
  const [chatWith, setChatWith] = useState<string | null>(null);
  const [toast, setToast] = useState<ResidentChat["toast"]>(null);
  const before = useRef<Before | null>(null);
  const transcripts = useRef<Record<string, ChatMessage[]>>({});
  const request = useRef(0);
  const walking = useRef(0);
  const toastTimer = useRef(0);

  const show = useCallback((kind: "journal" | "hint") => {
    window.clearTimeout(toastTimer.current);
    setToast(kind);
    toastTimer.current = window.setTimeout(() => setToast(null), TOAST_MS);
  }, []);

  const open = useCallback((agentId: string) => {
    const a = lookup(agentId);
    if (!a) return;
    before.current = { id: agentId, name: a.name, town: a.town, opinion: a.opinion, trust: trustFor(agentId) };
    window.clearTimeout(toastTimer.current);
    setToast(null);
    setChatWith(agentId);
  }, [lookup, trustFor]);

  const begin = useCallback((agentId: string, { here = false } = {}) => {
    const mine = ++request.current;
    window.clearTimeout(walking.current);
    if (here || !scene) return open(agentId);
    const arrive = () => {
      if (mine !== request.current) return;
      request.current++;
      window.clearTimeout(walking.current);
      open(agentId);
    };
    if (!scene.approachAgent(agentId, arrive)) return open(agentId);
    if (mine === request.current) walking.current = window.setTimeout(arrive, WALK_PATIENCE_MS);
  }, [scene, open]);

  /** Write the page. Runs once per conversation, whichever way it ends. */
  const finish = useCallback((tell: boolean) => {
    const was = before.current;
    before.current = null;
    if (!was) return;
    const now = lookup(was.id) ?? feed.state.agents[was.id];
    const lines = (transcripts.current[was.id] ?? []).filter(said);
    const playerId = profile?.playerId;
    // The hosted replay keeps no personal history.
    if (DEMO_MODE || !playerId || lines.length === 0) return;
    void (async () => {
      if (!await registerPlayerCapability(playerId)) return;
      const res = await fetch("/api/journal/entry", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...playerCapabilityHeaders() },
        body: JSON.stringify({
          user_id: playerId, agent_id: was.id, agent_name: now?.name ?? was.name, town: now?.town ?? was.town,
          transcript: lines.map((m) => ({ role: m.role, content: m.content, ts: m.timestamp })),
          opinion_before: was.opinion, opinion_after: now?.opinion ?? was.opinion,
          trust_before: was.trust, trust_after: trustFor(was.id),
        }),
      });
      if (res.ok && tell) show("journal");
    })().catch((err) => console.warn("[Township] journal POST failed:", err));
  }, [feed, lookup, trustFor, profile?.playerId, show]);

  const close = useCallback(() => {
    request.current++;
    window.clearTimeout(walking.current);
    const id = before.current?.id;
    const talked = Boolean(id && (transcripts.current[id] ?? []).some(said));
    setChatWith(null);
    if (!DEMO_MODE && !talked) show("hint");
    finish(true);
  }, [finish, show]);

  const agent = chatWith ? lookup(chatWith) ?? null : null;
  // Someone who cannot be found any more cannot be talked to; a player must
  // never be held still by a conversation nobody can see.
  const gone = chatWith !== null && agent === null;
  const last = useRef(finish);
  useEffect(() => { last.current = finish; }, [finish]);
  useEffect(() => { if (gone) last.current(false); }, [gone]);
  useEffect(() => () => {
    request.current++;
    window.clearTimeout(walking.current);
    window.clearTimeout(toastTimer.current);
    last.current(false);
    setChatWith(null);
  }, [town]);
  useEffect(() => { scene?.setPlayerInputEnabled(agent === null); }, [scene, agent]);
  // They stood still for us. Now they may go.
  useEffect(() => (chatWith ? () => scene?.takeLeave() : undefined), [scene, chatWith]);

  const onTranscript = useCallback((agentId: string, messages: ChatMessage[]) => {
    transcripts.current[agentId] = messages;
    // Met means words were exchanged, not that a panel flashed open.
    if (messages.some(said)) markAgentMet(agentId);
  }, [markAgentMet]);
  const dismissToast = useCallback(() => setToast(null), []);
  return { agent, toast, dismissToast, begin, close, onTranscript };
}
