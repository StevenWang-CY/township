/**
 * voice — hearing somebody, and being heard.
 *
 * Their words read aloud through the town's own server, and yours taken down
 * while you hold a button. Both are optional: without a key on the server
 * they say so and the conversation goes on in writing. Everything here ends
 * with the conversation, including a microphone that was still being asked
 * for when it closed.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { fnv1a } from "../../lib/hash";
import { sound } from "../../lib/sound";
import { withoutGestures } from "./SpeechText";
import { within } from "./within";

/** What the voice service takes at once. */
const SPOKEN_MAX = 1000;

/** Voices the service offers everyone. Each resident keeps one, drawn from
 *  their id: never from a name, an age or where somebody comes from. */
const VOICES = [
  "21m00Tcm4TlvDq8ikWAM", "29vD33N1CtxCmqQRPOHJ", "EXAVITQu4vr4xnSDxMaL",
  "MF3mGyEYCl7XYWbV9V6O", "TxGEqnHWrfWFTfGW9XjX", "pNInz6obpgDQGcFmaJgB",
];

export type VoiceState = "loading" | "playing" | "failed";

class NoVoice extends Error {}

async function read(text: string, agentId: string, signal: AbortSignal, onStart: () => void): Promise<void> {
  const patience = within(signal);
  /** What has to be put away, however this ends. */
  const after = [patience.over];
  try {
    const res = await fetch("/api/tts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: withoutGestures(text).slice(0, SPOKEN_MAX), voice_id: VOICES[fnv1a(agentId) % VOICES.length] }),
      signal: patience.signal,
    });
    if (!res.ok) throw new NoVoice(String(res.status));
    const blob = await res.blob();
    patience.over();
    signal.throwIfAborted();
    const url = URL.createObjectURL(blob);
    const player = new Audio(url);
    after.push(() => player.pause(), () => URL.revokeObjectURL(url));
    await new Promise<void>((resolve, reject) => {
      signal.addEventListener("abort", () => resolve(), { once: true });
      player.onended = () => resolve();
      player.onerror = () => reject(new Error("voice playback"));
      player.play().then(() => {
        if (signal.aborted) return;
        after.push(sound.voice());
        onStart();
      }, reject);
    });
  } finally {
    for (const put of after) put();
  }
}

export interface Voice {
  /** The line being read, and how far along it is. */
  line: { id: string; state: VoiceState } | null;
  /** The server has no voice to give anybody. */
  none: boolean;
  read: (id: string, text: string) => void;
  stop: () => void;
}

/** One voice at a time: asking for a second line ends the first. */
export function useVoice(agentId: string): Voice {
  const [line, setLine] = useState<Voice["line"]>(null);
  const [none, setNone] = useState(false);
  const current = useRef<AbortController | null>(null);
  const stop = useCallback(() => {
    current.current?.abort();
    current.current = null;
    setLine(null);
  }, []);
  const start = useCallback((id: string, text: string) => {
    current.current?.abort();
    const mine = new AbortController();
    current.current = mine;
    const now = (state: VoiceState | null) => { if (!mine.signal.aborted) setLine(state && { id, state }); };
    now("loading");
    read(text, agentId, mine.signal, () => now("playing")).then(() => now(null), (err) => {
      now("failed");
      if (err instanceof NoVoice) setNone(true);
    });
  }, [agentId]);
  useEffect(() => () => { current.current?.abort(); }, []);
  return { line, none, read: start, stop };
}

/* ── The microphone ─────────────────────────────────────────── */

export interface Mic {
  recording: boolean;
  /** Why nothing was taken down, in words for the visitor. */
  trouble: string | null;
  hold: () => void;
  release: () => void;
}

const FILE: Array<[string, string]> = [["mp4", "voice.m4a"], ["ogg", "voice.ogg"]];

/** Hold to speak, let go to have it written into the box. */
export function useMic(onWords: (words: string) => void): Mic {
  const [recording, setRecording] = useState(false);
  const [trouble, setTrouble] = useState<string | null>(null);
  const holding = useRef(false);
  const recorder = useRef<MediaRecorder | null>(null);
  const life = useRef(new AbortController());
  const words = useRef(onWords);
  useEffect(() => { words.current = onWords; });

  const release = useCallback(() => {
    holding.current = false;
    if (recorder.current?.state === "recording") recorder.current.stop();
    recorder.current = null;
    setRecording(false);
  }, []);

  useEffect(() => {
    // Development mode mounts everything twice.
    if (life.current.signal.aborted) life.current = new AbortController();
    return () => {
      life.current.abort();
      release();
    };
  }, [release]);

  const hold = useCallback(async () => {
    if (holding.current) return;
    holding.current = true;
    setTrouble(null);
    const { signal } = life.current;
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      holding.current = false;
      return setTrouble("This browser cannot record. You can type instead.");
    }
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      holding.current = false;
      if (!signal.aborted) setTrouble("The microphone is blocked. Allow it in the browser’s settings, or type.");
      return;
    }
    const letGo = () => stream.getTracks().forEach((track) => track.stop());
    // The button can be let go while the browser is still asking.
    if (!holding.current || signal.aborted) return letGo();

    const taking = new MediaRecorder(stream);
    const heard: Blob[] = [];
    recorder.current = taking;
    taking.ondataavailable = (e) => { if (e.data.size > 0) heard.push(e.data); };
    taking.onstop = async () => {
      letGo();
      if (signal.aborted) return;
      const type = taking.mimeType || heard[0]?.type || "audio/webm";
      const text = await takeDown(new Blob(heard, { type }), type, signal);
      if (signal.aborted) return;
      if (text) words.current(text);
      else setTrouble("No words came through. You can type instead.");
    };
    taking.start();
    setRecording(true);
  }, []);

  return { recording, trouble, hold: () => void hold(), release };
}

async function takeDown(audio: Blob, type: string, signal: AbortSignal): Promise<string | null> {
  if (audio.size === 0) return null;
  const patience = within(signal);
  try {
    const form = new FormData();
    form.append("audio", audio, FILE.find(([kind]) => type.includes(kind))?.[1] ?? "voice.webm");
    const res = await fetch("/api/transcribe", { method: "POST", body: form, signal: patience.signal });
    if (!res.ok) return null;
    const { transcript, error } = await res.json() as { transcript?: string; error?: string };
    return error ? null : transcript?.trim() || null;
  } catch {
    return null;
  } finally {
    patience.over();
  }
}
