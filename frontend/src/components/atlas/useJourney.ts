/**
 * useJourney — the timing of a trip between two towns.
 *
 * The paper comes over the old town, and the caller changes towns behind it.
 * The way is drawn across the map, and waits at the far end for as long as
 * the new town needs. Then the picture gives out into the paper, and the
 * paper lifts. About 1.6 seconds in all; any key or press ends it early.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { reducedMotion } from "../../lib/motion";
import { useLayerStack } from "../../hooks/useLayerStack";

/** The paper is over the old town. */
export const COVER = 180;
/** The ride itself, and the breath before it. */
const SET_OFF = 90;
const RIDE = 940;
/** The picture gives out, then the paper lifts. */
const CLOSE = 260;
export const LIFT = 320;
/** Reduced motion: long enough to read a name and a line. */
const READ = 1400;
/** A town that is not ready by now has its own way of saying so. */
const PATIENCE = 6000;
/** Building the next town holds everything up for a moment. The bus waits
 *  with it; it does not jump ahead. */
const LONGEST_FRAME = 40;

export type Phase = "riding" | "closed" | "lifting";

export interface JourneyOptions {
  /** The new town can be shown. */
  ready: boolean;
  /** Nothing of the old town shows any more: change towns now. */
  onCovered: () => void;
  /** The new town is in full view. */
  onDone: () => void;
}

const glide = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

function after(ms: number, then: () => void): () => void {
  const timer = window.setTimeout(then, ms);
  return () => window.clearTimeout(timer);
}

export function useJourney({ ready, onCovered, onDone }: JourneyOptions): { phase: Phase; progress: number; skip: () => void } {
  const [still] = useState(reducedMotion);
  const [phase, setPhase] = useState<Phase>("riding");
  const [progress, setProgress] = useState(still ? 1 : 0);
  const [arrived, setArrived] = useState(false);
  const covered = useRef(false);
  const hurried = useRef(false);
  const calls = useRef({ onCovered, onDone });
  useEffect(() => { calls.current = { onCovered, onDone }; });

  const cover = useCallback(() => {
    if (covered.current) return;
    covered.current = true;
    calls.current.onCovered();
  }, []);
  useEffect(() => after(still ? 0 : COVER, cover), [cover, still]);

  useEffect(() => {
    if (arrived) return;
    if (still) return after(READ, () => setArrived(true));
    let raf = 0;
    let gone = -SET_OFF;
    let last = performance.now();
    const step = (now: number) => {
      gone += Math.min(now - last, LONGEST_FRAME);
      last = now;
      const t = Math.max(0, Math.min(1, gone / RIDE));
      setProgress(glide(t));
      if (t < 1) raf = requestAnimationFrame(step);
      else setArrived(true);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [arrived, still]);

  // We are there. Now the town has to be.
  useEffect(() => {
    if (arrived && phase === "riding") return after(ready ? 0 : PATIENCE, () => setPhase("closed"));
  }, [arrived, ready, phase]);

  useEffect(() => {
    const done = () => calls.current.onDone();
    if (phase === "closed") return after(still || hurried.current ? 0 : CLOSE, still ? done : () => setPhase("lifting"));
    if (phase === "lifting") return after(LIFT, done);
  }, [phase, still]);

  const skip = useCallback(() => {
    hurried.current = true;
    cover();
    setProgress(1);
    setArrived(true);
  }, [cover]);
  useLayerStack(!arrived, skip);
  useEffect(() => {
    if (arrived) return;
    const onKey = (e: KeyboardEvent) => {
      // Not the key press that set us off, still held down.
      if (e.repeat || (e.key !== "Enter" && e.key !== " ")) return;
      e.preventDefault();
      skip();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [arrived, skip]);

  return { phase, progress, skip };
}
