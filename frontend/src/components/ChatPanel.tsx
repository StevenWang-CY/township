/**
 * ChatPanel — talking with somebody, in a town that is running for real.
 *
 * The two of you stand at the top, face to face; below is what has been said,
 * theirs in the voice of the town and yours beside it. There is always
 * something to ask them that is about them. Nothing here is scored: how they
 * feel about you shows in how near they stand and, when it turns, in a line.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type FormEvent, type KeyboardEvent } from "react";
import { useUserProfile } from "../context/UserProfileContext";
import { playerLook } from "../game/people/look";
import { useLayerStack } from "../hooks/useLayerStack";
import { useScenario } from "../hooks/useScenario";
import { useIsPhone, useMediaQuery } from "../lib/breakpoints";
import type { OpinionPoint } from "../lib/attribution";
import { sound } from "../lib/sound";
import { stanceTier } from "../lib/stance";
import { displayNames } from "../lib/story/names";
import { typeset } from "../lib/story/cut";
import type { AgentState, ChatMessage } from "../types/messages";
import Icon from "./Icon";
import Exchange from "./person/Exchange";
import { lightAt } from "./person/ground";
import Meeting, { type Part } from "./person/Meeting";
import { failureLine, openingLine, waitingLine } from "./person/meetingWords";
import { questionsFor } from "./person/questions";
import { useConversation } from "./person/useConversation";
import { useDialogFocus } from "./person/useDialogFocus";
import { useMic, useVoice, type Voice } from "./person/voice";
import { fullName, stanceWords } from "./person/words";
import { knit } from "./town/knit";
import "./person/person.css";
import "./person/chat.css";

export interface ChatPanelProps {
  agent: AgentState;
  onClose: () => void;
  /** What has been said on this visit; the journal is written from it. */
  onTranscriptChange?: (agentId: string, messages: ChatMessage[]) => void;
  /** The visitor is standing in this town, not looking in from outside. */
  playerPresent?: boolean;
  /** Everyone, by id, so the questions can name people they know. */
  people?: Record<string, AgentState>;
  /** Their opinions so far, so the questions can be about the last change. */
  history?: readonly OpinionPoint[];
  /** The town's hour, for the light. */
  hour?: number;
}

const OFFERED = 3;
/** A model that has been quiet this long deserves a word. */
const SLOW_MS = 10_000;
/** How long they talk with their hands over an answer. */
const speakingTime = (text: string) => Math.max(1400, Math.min(7000, text.length * 45));

/** True once `on` has lasted for a while. */
function useLasting(on: boolean, ms: number): boolean {
  const [lasted, setLasted] = useState(false);
  useEffect(() => {
    if (!on) return;
    const timer = window.setTimeout(() => setLasted(true), ms);
    return () => { window.clearTimeout(timer); setLasted(false); };
  }, [on, ms]);
  return on && lasted;
}

/** Who is moving their mouth: whoever spoke last, for as long as it takes. */
function useSpeaking(lines: readonly ChatMessage[], voice: Voice["line"]): Part | null {
  const [talking, setTalking] = useState<Part | null>(null);
  const count = useRef(lines.length);
  useEffect(() => {
    const fresh = lines.length > count.current;
    count.current = lines.length;
    const last = [...lines].reverse().find((l) => l.role !== "system");
    if (!fresh || !last) return;
    setTalking(last.role === "user" ? "you" : "them");
    const timer = window.setTimeout(() => setTalking(null), speakingTime(last.content));
    return () => window.clearTimeout(timer);
  }, [lines]);
  return voice?.state === "playing" ? "them" : talking;
}

/** Your side: say it, speak it, or hand it over. */
function Saying({ agent, disabled, onSay }: { agent: AgentState; disabled: boolean; onSay: (text: string) => boolean }) {
  const [text, setText] = useState("");
  const box = useRef<HTMLTextAreaElement>(null);
  const touch = useMediaQuery("(pointer: coarse)");
  const mic = useMic(useCallback((words: string) => {
    setText((before) => (before.trim() ? `${before.trim()} ${words}` : words));
    box.current?.focus();
  }, []));

  // A hand on the keyboard stays there: into the box to begin with, and back
  // into it after each answer. A phone would raise its keyboard over the town.
  // A tick late, or the E that said hello would be typed into it.
  useEffect(() => {
    if (disabled || touch) return;
    const timer = window.setTimeout(() => box.current?.focus({ preventScroll: true }), 0);
    return () => window.clearTimeout(timer);
  }, [disabled, touch]);

  const send = () => { if (onSay(text)) setText(""); };
  const submit = (e: FormEvent) => { e.preventDefault(); send(); };
  const writing = useRef(false);
  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    // Still holding the key that opened the conversation.
    if (e.repeat && !writing.current) return e.preventDefault();
    writing.current = true;
    // Enter while composing Chinese, Japanese or Korean chooses a word.
    if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing || e.keyCode === 229) return;
    e.preventDefault();
    send();
  };
  const isPress = (e: KeyboardEvent) => e.key === " " || e.key === "Enter";
  return (
    <>
      <form className="chat-box" onSubmit={submit}>
        <textarea
          ref={box} rows={1} maxLength={4000} value={text} onChange={(e) => setText(e.target.value)} onKeyDown={onKeyDown}
          aria-label={`Say something to ${fullName(agent)}`} placeholder="Say something" disabled={disabled}
        />
        <button
          type="button" className="btn btn--quiet btn--icon chat-mic" disabled={disabled} aria-pressed={mic.recording}
          aria-label="Hold to speak" title="Hold to speak"
          onPointerDown={(e) => {
            if (e.button !== 0) return;
            e.preventDefault();
            e.currentTarget.setPointerCapture(e.pointerId);
            mic.hold();
          }}
          onPointerUp={mic.release} onPointerCancel={mic.release} onBlur={mic.release}
          onKeyDown={(e) => { if (isPress(e) && !e.repeat) { e.preventDefault(); mic.hold(); } }}
          onKeyUp={(e) => { if (isPress(e)) { e.preventDefault(); mic.release(); } }}
        ><Icon name="mic" /></button>
        <button type="submit" className="btn btn--primary btn--icon" disabled={disabled || !text.trim()} aria-label="Say it">
          <Icon name="arrow-right" />
        </button>
      </form>
      {(mic.recording || mic.trouble) && <p className="where" role="status">{mic.recording ? "Listening. Let go when you are done." : mic.trouble}</p>}
    </>
  );
}

function Talk({ agent, onClose, onTranscriptChange, playerPresent = false, people, history, hour = 12 }: ChatPanelProps) {
  const { cast, optionColor, optionLabel, undecidedId } = useScenario();
  const { profile, preferences } = useUserProfile();
  const who = useMemo(() => {
    const name = displayNames(people?.[agent.id] ? Object.values(people) : [agent])[agent.id];
    return { ...name, short: typeset(name.short), full: typeset(name.full) };
  }, [agent, people]);
  const talk = useConversation(agent.id, who, onTranscriptChange);
  const { lines, waiting, failure, auto, over, trust } = talk;
  const voice = useVoice(agent.id);
  const speaking = useSpeaking(lines, voice.line);
  const slow = useLasting(waiting !== null, SLOW_MS);
  const phone = useIsPhone();

  const panel = useRef<HTMLElement>(null);
  const scroll = useRef<HTMLDivElement>(null);
  useDialogFocus(true, panel);
  useLayerStack(true, onClose);
  useEffect(() => { sound.cue("page"); }, []);

  // The opening is written once, from how things stood when you walked up.
  const [first] = useState(() => openingLine(who, lines.length > 0 || Boolean(profile?.metAgents?.includes(agent.id)), trust, playerPresent));

  // Read aloud, for whoever asked for that in the settings.
  const { readAloud } = preferences;
  const { read, stop } = voice;
  const heard = useRef(lines.length);
  useEffect(() => {
    const last = lines[lines.length - 1];
    const fresh = lines.slice(heard.current).reverse().find((l) => l.role === "agent");
    heard.current = lines.length;
    if (last && fresh && readAloud) read(fresh.id, fresh.content);
  }, [lines, readAloud, read]);
  useEffect(() => { if (!readAloud) stop(); }, [readAloud, stop]);

  // Follow the talk, but never past the last question: a long answer is read
  // from its beginning, and so is a talk nobody has begun.
  useEffect(() => {
    const box = scroll.current;
    if (!box) return;
    const questions = box.querySelectorAll<HTMLElement>(".exchange-line--user");
    const last = questions[questions.length - 1];
    const calm = preferences.reducedMotion || window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    box.scrollTo({ top: last ? last.offsetTop - 14 : waiting || failure ? box.scrollHeight : 0, behavior: calm ? "instant" : "smooth" });
  }, [lines, waiting, failure, preferences.reducedMotion]);

  const asked = new Set(lines.filter((l) => l.role === "user").map((l) => l.content));
  const offered = waiting || auto ? [] : questionsFor({ agent, people, history, undecidedId, labelOf: optionLabel }).filter((q) => !asked.has(q)).slice(0, OFFERED);
  /** The control just pressed is about to go: keep the keyboard inside. */
  const stay = () => panel.current?.focus({ preventScroll: true });
  const say = (text: string) => { stay(); return talk.say(text); };

  const option = agent.opinion?.candidate ?? undecidedId;
  const undecided = option === undecidedId;
  const confidence = agent.opinion?.confidence ?? 0;
  const tier = stanceTier({ confidence, undecided });
  const color = undecided ? null : optionColor(option);
  const you = useMemo(
    () => playerLook(profile?.spriteKey, profile?.agentId || profile?.name || "visitor", profile?.outfitKey),
    [profile?.spriteKey, profile?.agentId, profile?.name, profile?.outfitKey],
  );

  return (
    <>
      <button type="button" className="chat-scrim" tabIndex={-1} aria-label="Walk away" onClick={onClose} />
      <section ref={panel} className="chat-panel" role="dialog" aria-modal="true" aria-labelledby="chat-name" tabIndex={-1}>
        <header>
          <div className="plate chat-plate" data-light={lightAt(hour)}>
            <Meeting
              you={you} them={cast.lookOf(agent.id)} mate={cast.partnerOf(agent.id)} id={agent.id} ring={{ color, confidence }} trust={trust}
              speaking={waiting ? null : speaking} thinking={waiting} scale={phone ? 3 : 4}
            />
            <button type="button" className="btn btn--quiet btn--icon chat-close" onClick={onClose} aria-label="Walk away"><Icon name="close" /></button>
          </div>
          <div className="chat-who">
            <h2 id="chat-name" className="title title--sm">{who.full}</h2>
            <p
              className={`stance${undecided ? " stance--undecided" : tier === "firm" || tier === "certain" ? " stance--sure" : ""}`}
              style={color ? { "--stance": color } as CSSProperties : undefined}
            >{stanceWords(tier, optionLabel(option))}</p>
          </div>
        </header>

        <div ref={scroll} className="chat-scroll">
          <div role="log" aria-label={`Conversation with ${who.full}`} aria-live="polite" aria-relevant="additions text">
            <p className="aside-line">{first}</p>
            <p className="where chat-note">{who.short} {who.plural ? "are characters" : "is a character"}, and a program speaks for them. Talking here never changes the count.</p>
            <Exchange lines={lines} agentId={agent.id} name={who.short} voice={voice} />
            {over && <p className="aside-line">The talk ran its course.</p>}
          </div>
          {waiting && <p className="aside-line chat-waiting" role="status">{waitingLine(waiting, slow, who)}</p>}
          {failure && (
            <div className="chat-failure" role="alert">
              <p>{failureLine(failure, who)}</p>
              {failure !== "nobody" && <button type="button" className="btn" onClick={() => { stay(); talk.again(); }}>{auto ? "Try again" : "Ask again"}</button>}
            </div>
          )}
          {offered.length > 0 && !failure && (
            <div className="chat-asks" role="group" aria-labelledby="chat-asks">
              <p id="chat-asks" className="where">You could ask {who.short}</p>
              {offered.map((q) => <button key={q} type="button" onClick={() => say(q)}>{knit(typeset(q))}</button>)}
            </div>
          )}
        </div>

        <footer className="chat-foot">
          {auto ? (
            <div className="chat-auto">
              <p>{over ? "Your character has finished." : "Your character is doing the talking."}</p>
              <button type="button" className="btn" onClick={() => talk.setAuto(false)}>Take over</button>
            </div>
          ) : <Saying agent={agent} disabled={waiting !== null} onSay={say} />}
          {profile && !auto && (
            <p className="where"><button type="button" className="person-link" disabled={waiting !== null} onClick={() => { stay(); talk.setAuto(true); }}>Let my character talk</button></p>
          )}
        </footer>
      </section>
    </>
  );
}

/** Each resident gets a conversation of its own, with its own beginning and end. */
export default function ChatPanel(props: ChatPanelProps) {
  const { scenario } = useScenario();
  const { profile } = useUserProfile();
  return <Talk key={JSON.stringify([scenario.id, profile?.playerId ?? "guest", props.agent.id])} {...props} />;
}
