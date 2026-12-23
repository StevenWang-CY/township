/**
 * Meeting — two people standing face to face.
 *
 * You walk up, they turn to you. Who is talking and who is thinking shows in
 * the bodies, the same ones as in the street, and so does how things are
 * between you: friends stand close, and somebody guarded keeps their
 * distance. Decoration to a screen reader; the words below say all of it.
 */
import { useEffect, useRef } from "react";
import { Actor } from "../../game/people/acting";
import { WALK_SPEED } from "../../game/people/gait";
import type { Look } from "../../game/people/look";
import { FEET_Y } from "../../game/people/painter";
import { reducedMotion } from "../../lib/motion";
import { TRUST_BAND } from "../../types/messages";
import { drawBody } from "./body";
import { APART, paintGround, type Ring } from "./ground";

const WIDTH = 80;
const HEIGHT = 44;
/** Where the soles are. */
const FLOOR = 37;
/** Texels between two people talking, by how they get on. */
const GAP = { friend: 20, warming: 26, guarded: 32, hostile: 36 } as const;
/** They look up when you are this near. */
const NOTICED = 26;

export type Part = "you" | "them";

interface MeetingProps {
  you: Look;
  them: Look;
  /** The other half of a couple. */
  mate: Look | null;
  /** Seeds their breath and blink. */
  id: string;
  ring: Ring;
  trust: number;
  speaking: Part | null;
  thinking: Part | null;
  scale: number;
}

export default function Meeting({ you, them, mate, id, ring, trust, speaking, thinking, scale }: MeetingProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const cue = useRef({ ring, trust, speaking, thinking });
  const tick = useRef<((ms: number) => void) | null>(null);

  useEffect(() => {
    const ctx = canvas.current?.getContext("2d");
    if (!canvas.current || !ctx) return;
    const ink = getComputedStyle(canvas.current).color;
    const still = reducedMotion();
    const middle = WIDTH / 2 - (mate ? APART / 2 : 0);
    const gapNow = () => GAP[TRUST_BAND(cue.current.trust)];

    const visitor = new Actor(`${id}|visitor`, you.elder);
    const resident = new Actor(id, them.elder);
    const partner = mate ? new Actor(`${id}+`, mate.elder) : null;
    for (const actor of [visitor, resident, partner]) if (actor) actor.still = still;
    visitor.facing = "right";
    let at = still ? middle - gapNow() / 2 : -12;
    let theirs = middle + gapNow() / 2;
    let met = still;
    let last = "";

    const toward = (x: number, goal: number, ms: number) => {
      const reach = (WALK_SPEED * 1.2 * ms) / 1000;
      return Math.abs(goal - x) <= reach ? goal : x + Math.sign(goal - x) * reach;
    };

    tick.current = (ms) => {
      const now = cue.current;
      const gap = gapNow();
      const mine = middle - gap / 2;
      const before = at;
      at = still ? mine : toward(at, mine, ms);
      const was = theirs;
      theirs = still ? middle + gap / 2 : met ? toward(theirs, middle + gap / 2, ms) : theirs;
      if (theirs - at <= NOTICED || met) resident.facing = "left";
      if (partner && resident.facing === "left") partner.facing = "left";
      if (!met && at === mine) {
        met = true;
        resident.gesture("nod");
      }
      visitor.speak(now.speaking === "you");
      visitor.setStance(now.thinking === "you" ? "think" : now.speaking === "them" ? "listen" : "idle");
      resident.speak(now.speaking === "them");
      resident.setStance(now.thinking === "them" ? "think" : now.speaking === "you" || now.thinking === "you" ? "listen" : "idle");
      partner?.setStance(now.speaking ? "listen" : "idle");

      const a = visitor.step(ms, Math.abs(at - before), at !== before);
      const b = resident.step(ms, Math.abs(theirs - was), theirs !== was);
      const c = partner?.step(ms, Math.abs(theirs - was), theirs !== was);
      const key = [a, b, c].map((f) => (f ? `${f.pose}${f.index}${f.view}` : "")).join() + [Math.round(at), Math.round(theirs), now.ring.color, now.ring.confidence].join();
      if (key === last) return;
      last = key;
      ctx.clearRect(0, 0, WIDTH, HEIGHT);
      paintGround(ctx, { feet: [Math.round(at) - 0.5], y: FLOOR - 1.5, ink });
      paintGround(ctx, { feet: mate ? [Math.round(theirs) - 0.5, Math.round(theirs) + APART - 0.5] : [Math.round(theirs) - 0.5], y: FLOOR - 1.5, ring: now.ring, ink });
      const top = FLOOR - FEET_Y;
      if (mate && c) drawBody(ctx, mate, c, theirs + APART, top - 1);
      drawBody(ctx, them, b, theirs, top);
      drawBody(ctx, you, a, at, top);
    };
    tick.current(0);
    if (still) return () => { tick.current = null; };

    let raf = 0;
    let then = performance.now();
    const loop = (now: number) => {
      tick.current?.(Math.min(64, now - then));
      then = now;
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      tick.current = null;
    };
  }, [you, them, mate, id]);

  const { color, confidence } = ring;
  useEffect(() => {
    cue.current = { ring: { color, confidence }, trust, speaking, thinking };
    // With motion the next frame shows it; without, this is the next frame.
    tick.current?.(0);
  }, [color, confidence, trust, speaking, thinking]);

  return <canvas ref={canvas} className="meeting" width={WIDTH} height={HEIGHT} aria-hidden="true" style={{ width: WIDTH * scale, height: HEIGHT * scale }} />;
}
