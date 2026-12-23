/**
 * Portrait and Figure — residents, drawn in the page by the same hand that
 * draws them in town.
 *
 * Nothing is loaded: the painter fills a small canvas with the person's own
 * frame at a whole number of screen pixels per texel, so a face in the rail
 * is exactly the face in the street. Both are decoration to assistive
 * technology; the name beside them is what is read out.
 */
import { useEffect, useRef, type CSSProperties } from "react";
import { useScenario } from "../hooks/useScenario";
import { ringStyleForTier, type StanceTier } from "../lib/stance";
import { Actor, type Stance } from "../game/people/acting";
import { WALK_SPEED, type Facing } from "../game/people/gait";
import { lookKey, type Look } from "../game/people/look";
import { FRAME_H, FRAME_W, Grid, paintFrame, writeFrame } from "../game/people/painter";
import { paletteFor } from "../game/people/palette";
import { poseAt, type PoseName, type View } from "../game/people/poses";
import { reducedMotion } from "../lib/motion";

const grid = new Grid();

/** Painted once however many lists somebody's face is in, and however often
 *  those come and go. A cell is 3 KB. */
const cells = new Map<string, HTMLCanvasElement>();
const CELLS = 800;

/** One painted cell as an offscreen canvas. */
function cell(look: Look, view: View, pose: PoseName, index: number): HTMLCanvasElement {
  const key = `${lookKey(look)}|${view}|${pose}|${index}`;
  const known = cells.get(key);
  if (known) return known;
  if (cells.size >= CELLS) cells.clear();
  const made = paint(look, view, pose, index);
  cells.set(key, made);
  return made;
}

function paint(look: Look, view: View, pose: PoseName, index: number): HTMLCanvasElement {
  paintFrame(grid, look, view, poseAt(pose, index, view, look.elder));
  const image = new ImageData(FRAME_W, FRAME_H);
  writeFrame(grid, paletteFor(look), image.data, FRAME_W, 0, 0);
  const canvas = document.createElement("canvas");
  canvas.width = FRAME_W;
  canvas.height = FRAME_H;
  // `crown` reads it straight back.
  canvas.getContext("2d", { willReadFrequently: true })?.putImageData(image, 0, 0);
  return canvas;
}

/** Topmost painted row, so hats and tall hair stay in the frame. */
function crown(source: HTMLCanvasElement): number {
  const data = source.getContext("2d")?.getImageData(0, 0, FRAME_W, FRAME_H).data;
  if (!data) return 0;
  for (let i = 3; i < data.length; i += 4) if (data[i] > 24) return Math.floor((i - 3) / 4 / FRAME_W);
  return 0;
}

/** Texels across a bust: a head, its hat, and a hint of shoulders. */
const BUST = 18;

export interface PortraitProps {
  agentId: string;
  /** Draw this look instead of the resident's own (the player's choices). */
  look?: Look;
  /** CSS pixels, square. */
  size?: number;
  /** Stance colour for the ring; omit for none. */
  ringColor?: string;
  ringTier?: StanceTier;
  className?: string;
}

export function Portrait({ agentId, look, size = 40, ringColor, ringTier, className }: PortraitProps) {
  const ref = useRef<HTMLCanvasElement>(null);
  const { cast } = useScenario();
  const person = look ?? cast.lookOf(agentId);
  const inner = size - (ringColor ? 4 : 0);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const dpr = window.devicePixelRatio || 1;
    // Whole device pixels per texel, and as many texels as then fit.
    const texel = Math.max(1, Math.round((inner * dpr) / BUST));
    const span = Math.round((inner * dpr) / texel);
    canvas.width = canvas.height = Math.round(inner * dpr);
    ctx.imageSmoothingEnabled = false;
    const source = cell(person, "down", "idle", 0);
    const top = Math.max(0, crown(source) - 1);
    ctx.drawImage(source, Math.round((FRAME_W - span) / 2), top, span, span, 0, 0, span * texel, span * texel);
  }, [person, inner]);

  const ring = ringColor ? ringStyleForTier(ringTier ?? "likely", ringColor) : null;
  return (
    <span
      className={`portrait${className ? ` ${className}` : ""}`}
      data-agent-id={agentId}
      aria-hidden="true"
      style={{
        width: size,
        height: size,
        ...(ring && {
          "--portrait-ring": ringTier ? ring.borderColor : ringColor,
          "--portrait-ring-style": ring.borderStyle,
        } as CSSProperties),
      }}
    >
      <canvas ref={ref} style={{ width: inner, height: inner }} />
    </span>
  );
}

export interface FigureProps {
  look: Look;
  /** CSS pixels per texel. Whole numbers keep it crisp. */
  scale?: number;
  /** Walking on the spot, or standing as they would in town. */
  walking?: boolean;
  stance?: Stance;
  facing?: Facing;
  /** Seeds the breath and the blink, so a line-up never moves in unison. */
  seed?: string;
  className?: string;
}

export function Figure({ look, scale = 4, walking = false, stance = "idle", facing = "down", seed = "figure", className }: FigureProps) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const actor = new Actor(seed, look.elder);
    actor.setStance(stance);
    actor.facing = facing;
    const still = reducedMotion();
    actor.still = still;
    let last = "";
    const draw = (ms: number) => {
      const f = actor.step(ms, walking && !still ? (WALK_SPEED * 0.9 * ms) / 1000 : 0, walking && !still);
      const key = `${f.view}:${f.pose}:${f.index}:${f.flip}`;
      if (key === last) return;
      last = key;
      const source = cell(look, f.view, f.pose, f.index);
      ctx.clearRect(0, 0, FRAME_W, FRAME_H);
      ctx.save();
      if (f.flip) { ctx.translate(FRAME_W, 0); ctx.scale(-1, 1); }
      ctx.drawImage(source, 0, 0);
      ctx.restore();
    };
    draw(0);
    if (still) return;
    let raf = 0;
    let then = performance.now();
    const loop = (now: number) => {
      draw(Math.min(64, now - then));
      then = now;
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [look, walking, stance, facing, seed]);

  return (
    <canvas
      ref={ref}
      className={`figure${className ? ` ${className}` : ""}`}
      width={FRAME_W}
      height={FRAME_H}
      aria-hidden="true"
      style={{ width: FRAME_W * scale, height: FRAME_H * scale }}
    />
  );
}

export default Portrait;
