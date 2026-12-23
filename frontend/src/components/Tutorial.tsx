/**
 * Tutorial — learning to walk by walking.
 *
 * Three words at your own feet, and nothing else: over people's heads is who
 * they are and what they say. The first lesson ends when you have taken a few
 * steps, the second when somebody is in reach; from there their card says the
 * rest. It never stops the town, covers it or asks to be dismissed, and it is
 * shown to a visitor once.
 */
import { useEffect, useRef, useState } from "react";
import { useMediaQuery } from "../lib/breakpoints";

const STORAGE_KEY = "township-tutorial-seen";
/** World pixels: about six paces. */
const WALKED = 90;
/** Somebody who would rather look around is left alone. */
const PATIENCE_MS = 25_000;
/** Phaser.Scenes.Events.POST_UPDATE, without loading Phaser for a word. */
const EACH_FRAME = "postupdate";

/** The part of the town scene a lesson needs. */
export interface LessonStage {
  events: {
    on(event: string, fn: (arg: never) => void): unknown;
    off(event: string, fn: (arg: never) => void): unknown;
  };
  getPlayerSprite(): { x: number; y: number } | null | undefined;
  screenFromWorld(x: number, y: number): { x: number; y: number };
}

type Lesson = "walk" | "meet";

const KEYS = [["W", "w", "ArrowUp"], ["A", "a", "ArrowLeft"], ["S", "s", "ArrowDown"], ["D", "d", "ArrowRight"]] as const;

/** The four keys as they lie under the hand. Each goes down with yours. */
function Keys() {
  const [held, setHeld] = useState<ReadonlySet<string>>(new Set());
  useEffect(() => {
    const press = (down: boolean) => (e: KeyboardEvent) => {
      const cap = KEYS.find(([, letter, arrow]) => e.key.toLowerCase() === letter || e.key === arrow)?.[0];
      if (!cap) return;
      setHeld((now) => {
        if (now.has(cap) === down) return now;
        const next = new Set(now);
        if (down) next.add(cap);
        else next.delete(cap);
        return next;
      });
    };
    const down = press(true);
    const up = press(false);
    const none = () => setHeld(new Set());
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", none);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", none);
    };
  }, []);
  return (
    <span className="lesson-keys">
      {KEYS.map(([cap]) => <kbd key={cap} className="key" data-key={cap} data-down={held.has(cap) || undefined}>{cap}</kbd>)}
    </span>
  );
}

function due(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) !== "1";
  } catch {
    return true;
  }
}

export default function Tutorial({ scene }: { scene: LessonStage }) {
  const [lesson, setLesson] = useState<Lesson | null>(() => (due() ? "walk" : null));
  const touch = useMediaQuery("(pointer: coarse)");
  const holder = useRef<HTMLDivElement>(null);
  const near = useRef(false);

  useEffect(() => {
    if (lesson !== null) return;
    try { localStorage.setItem(STORAGE_KEY, "1"); } catch { /* taught again next time */ }
  }, [lesson]);

  // At your feet, and counting your steps.
  useEffect(() => {
    if (!lesson) return;
    let from: { x: number; y: number } | null = null;
    let walked = 0;
    const follow = () => {
      const you = scene.getPlayerSprite();
      const el = holder.current;
      if (!you || !el) return;
      const at = scene.screenFromWorld(you.x, you.y);
      el.style.transform = `translate3d(${Math.round(at.x)}px, ${Math.round(at.y)}px, 0)`;
      el.hidden = false;
      if (from) walked += Math.hypot(you.x - from.x, you.y - from.y);
      from = { x: you.x, y: you.y };
      if (lesson === "walk" && walked > WALKED) setLesson("meet");
    };
    scene.events.on(EACH_FRAME, follow);
    return () => { scene.events.off(EACH_FRAME, follow); };
  }, [scene, lesson]);

  // Someone in reach ends it: they have a card of their own. So does talking
  // to somebody before taking a step.
  useEffect(() => {
    if (!lesson) return;
    const end = () => setLesson(null);
    if (lesson === "meet" && near.current) return end();
    const reach = (id: string | null) => {
      near.current = id !== null;
      if (id && lesson === "meet") end();
    };
    scene.events.on("proximity-agent", reach);
    scene.events.on("player-interact", end);
    const timer = lesson === "meet" ? window.setTimeout(end, PATIENCE_MS) : 0;
    return () => {
      scene.events.off("proximity-agent", reach);
      scene.events.off("player-interact", end);
      window.clearTimeout(timer);
    };
  }, [scene, lesson]);

  if (!lesson) return null;
  return (
    <div ref={holder} className="lesson" role="status" hidden>
      <p key={lesson} className="lesson-words">
        {lesson === "meet" ? "Find a neighbor" : touch ? "Hold to walk" : (
          <>
            Walk with these
            <Keys />
          </>
        )}
      </p>
    </div>
  );
}
