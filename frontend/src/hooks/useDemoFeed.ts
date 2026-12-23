/**
 * useDemoFeed — the replay, as React sees it.
 *
 * The recording plays in a ReplayEngine (demo/engine.ts) that knows nothing
 * of React: it fetches, keeps time and hands events to the stage. This hook
 * owns one engine per recording and drives it once per animation frame while
 * the tab is visible. Components read it through DemoPlayerContext, each
 * subscribing to the part it shows.
 */
import { useEffect, useMemo, useRef } from "react";
import { demoUrl } from "../demo/demoMode";
import { ReplayEngine, type EngineView, type PlayMode } from "../demo/engine";
import { openingDue, townFromLocation } from "../demo/opening";
import type { DemoSpeed } from "../demo/pacing";
import { LONGEST_FRAME_MS } from "../game/town/clock";
import { fetchJson } from "../lib/fetchJson";

export interface DemoPlayer extends Omit<EngineView, "ws"> {
  scenarioId: string;
  engine: ReplayEngine;
  play: () => void;
  pause: () => void;
  toggle: () => void;
  setSpeed: (s: DemoSpeed) => void;
  /** Stand where exactly `i` events have happened. */
  seekTo: (i: number) => void;
  seekBy: (delta: number) => void;
  /** Stand at a moment of playing time (story time when there is a story). */
  seekToTime: (ms: number) => void;
  /** Go to a scene and play it. */
  goToStep: (index: number) => void;
  skipToRound: (round: number) => void;
  /** The first conversation, from a breath before it. */
  skipToTalk: () => void;
  setTown: (town: string | null) => void;
  setMode: (mode: PlayMode) => void;
}

/** Everything a component can ask of a replay, over one view of it. */
export function playerOf(engine: ReplayEngine, view: EngineView, scenarioId: string): DemoPlayer {
  const { ws: _ws, ...rest } = view;
  return {
    ...rest,
    scenarioId,
    engine,
    play: () => engine.play(),
    pause: () => engine.pause(),
    toggle: () => (engine.view.playing ? engine.pause() : engine.play()),
    setSpeed: (s) => engine.setSpeed(s),
    seekTo: (i) => engine.seekTo(i),
    seekBy: (d) => engine.seekTo(engine.view.position + d),
    seekToTime: (ms) => engine.seekToTime(ms),
    goToStep: (i) => { engine.seekToStep(i); engine.play(); },
    skipToRound: (round) => {
      const c = engine.view.chapters.find((x) => x.round === round);
      if (c) engine.seekTo(c.index + 1);
    },
    skipToTalk: () => {
      const talk = engine.timing?.placed.find((p) => p.step.kind === "talk");
      if (talk) engine.seekToStep(talk.index);
      else if (engine.view.talkIndex >= 0) engine.seekToTime(Math.max(0, (engine.timing?.timeAt(engine.view.talkIndex) ?? 0) - 4000));
      engine.play();
    },
    setTown: (town) => { if (town !== engine.view.town) void engine.setTown(town); },
    setMode: (mode) => { void engine.setMode(mode); },
  };
}

export function useReplayEngine(scenarioId: string, enabled: boolean, feedFile?: string | null, firstTown?: string | null): ReplayEngine {
  const base = (feedFile || `${scenarioId}.json`).replace(/\.json$/, "");
  const engine = useMemo(() => new ReplayEngine({
    json: (file) => fetchJson(demoUrl(file)),
  }, base), [base]);

  // One engine per recording: the last one closes when the next one opens
  // (and not on unmount, which development runs twice).
  const current = useRef<ReplayEngine | null>(null);
  useEffect(() => {
    if (!enabled || !scenarioId || current.current === engine) return;
    current.current?.close();
    current.current = engine;
    // The title page starts it, when there is one; otherwise it just begins.
    void engine.open(townFromLocation() ?? firstTown ?? null, !openingDue(scenarioId));
  }, [engine, enabled, scenarioId, firstTown]);

  useEffect(() => {
    let raf = 0;
    let then = performance.now();
    const loop = (now: number) => {
      // A slow device shows fewer frames of the same story, at the same
      // speed. A long gap is a sleeping laptop, not elapsed story.
      engine.advance(Math.min(LONGEST_FRAME_MS, now - then));
      then = now;
      raf = requestAnimationFrame(loop);
    };
    const wake = () => {
      cancelAnimationFrame(raf);
      if (document.hidden) return;
      then = performance.now();
      raf = requestAnimationFrame(loop);
    };
    wake();
    document.addEventListener("visibilitychange", wake);
    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener("visibilitychange", wake);
    };
  }, [engine]);

  return engine;
}
