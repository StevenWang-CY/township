/**
 * Picture — a painting, at this hour.
 *
 * The paintings are made in plain daylight. The hour lays a wash of its own
 * colour over them, and after dusk the windows come on one by one, because
 * somebody is home. Around the painting the land's own colour runs a little
 * further and gives out into the page.
 */
import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import type { Daylight } from "../../game/town/daylight";
import { reducedMotion } from "../../lib/motion";
import { washMask } from "./edge";
import { findGlass, windowsOf, type Rect, type Window } from "./glass";
import { GLOW_SCALE, paintLamps } from "./lamps";

interface PictureProps {
  src: string;
  /** The same painting at twice the size, for in-between scales. */
  src2x?: string | null;
  /** Size in the painting's own pixels. */
  width: number;
  height: number;
  light: Daylight;
  /** Where people live: windows are looked for here, and the street glows. */
  homes?: readonly Rect[];
  /** Let the paint give out into the page instead of stopping at the frame. */
  loose?: boolean;
  /** The painting has arrived; `land` is the colour of its open country. */
  onReady?: (land: string) => void;
  onMissing?: () => void;
  className?: string;
}

/** How far the bare wash runs past a loose painting, in its own pixels. */
const BLEED = 40;
/** Dusk takes this long to arrive when the replay turns an hour. */
const DUSK_MS = 2400;
const NOWHERE: readonly Rect[] = [];

interface Seen { src: string; windows: Window[]; land: string }

/** What there is to know about a painting once it has arrived. */
function study(image: HTMLImageElement, width: number, height: number, homes?: readonly Rect[]): Omit<Seen, "src"> {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return { windows: [], land: "transparent" };
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(image, 0, 0, width, height);
  const { data } = ctx.getImageData(0, 0, width, height);
  return {
    windows: windowsOf(findGlass(data, width, height, homes)),
    land: landOf(data, width, height),
  };
}

/** The commonest colour along the painting's border: open country. */
function landOf(data: Uint8ClampedArray, width: number, height: number): string {
  const seen = new Map<number, number>();
  const take = (x: number, y: number) => {
    const o = (y * width + x) * 4;
    const key = (data[o] << 16) | (data[o + 1] << 8) | data[o + 2];
    seen.set(key, (seen.get(key) ?? 0) + 1);
  };
  for (let d = 4; d < 28; d += 4) {
    for (let x = 0; x < width; x += 2) { take(x, d); take(x, height - 1 - d); }
    for (let y = 0; y < height; y += 2) { take(d, y); take(width - 1 - d, y); }
  }
  const [color] = [...seen].reduce((best, next) => (next[1] > best[1] ? next : best));
  return `#${color.toString(16).padStart(6, "0")}`;
}

/** The hour's light as print would hold it: never quite as strong as outside. */
export function skyOver(light: Daylight): number[] {
  const give = 0.26 - 0.14 * light.lamps;
  return light.ambient.map((v) => v + (1 - v) * give);
}

export default function Picture({ src, src2x, width, height, light, homes, loose = false, onReady, onMissing, className }: PictureProps) {
  const image = useRef<HTMLImageElement>(null);
  const glass = useRef<HTMLCanvasElement>(null);
  const glow = useRef<HTMLCanvasElement>(null);
  const level = useRef(light.lamps);
  const [studied, setStudied] = useState<Seen | null>(null);
  const [crisp, setCrisp] = useState(false);
  const seen = studied?.src === src ? studied : null;

  // Whole device pixels per texel are drawn as they are; anything between
  // comes down from the double-size painting, which keeps its edges.
  useEffect(() => {
    const node = image.current;
    if (!node || typeof ResizeObserver === "undefined") return;
    const measure = () => {
      const ratio = (node.clientWidth * (window.devicePixelRatio || 1)) / width;
      setCrisp(!src2x || (ratio > 0.9 && Math.abs(ratio - Math.round(ratio)) < 0.02));
    };
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, [width, src2x]);

  useEffect(() => {
    const panes = glass.current?.getContext("2d");
    const halo = glow.current?.getContext("2d");
    if (!panes || !halo || !seen) return;
    const paint = (lamps: number) => paintLamps({ panes, glow: halo }, seen.windows, homes ?? NOWHERE, lamps, width, height);
    const from = level.current;
    const to = light.lamps;
    if (reducedMotion() || Math.abs(to - from) < 0.01) {
      level.current = to;
      paint(to);
      return;
    }
    let raf = 0;
    const start = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / DUSK_MS);
      level.current = from + (to - from) * t;
      paint(level.current);
      if (t < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [seen, light.lamps, homes, width, height]);

  const land = useMemo(() => ({ width: width + BLEED * 2, height: height + BLEED * 2, inset: 22, rough: 20, soft: 5, corner: 100, seed: 7 }), [width, height]);
  const masks = useMemo<CSSProperties | undefined>(() => (loose
    ? {
      "--bleed-x": `${(BLEED / width) * 100}%`,
      "--bleed-y": `${(BLEED / height) * 100}%`,
      "--in-x": `${(BLEED / (width + BLEED * 2)) * 100}%`,
      "--in-y": `${(BLEED / (height + BLEED * 2)) * 100}%`,
      "--shape": washMask({ ...land, body: 1 }),
      "--density": washMask({ ...land, body: 0.46, rim: 0.86 }),
      "--drawing": washMask({ width, height, inset: 18, rough: 12, soft: 11, dry: 6, corner: 72, seed: 11 }),
    } as CSSProperties
    : undefined), [loose, width, height, land]);

  // Golden hour is a little brighter than day: a wash can only take light
  // away, so the brightness is given back to the painting itself.
  const sky = skyOver(light);
  const top = Math.max(1, ...sky);
  const hour = sky.map((v) => Math.round((v / top) * 255)).join(" ");

  return (
    <div
      className={`picture${loose ? " picture--loose" : ""}${seen ? " is-dry" : ""}${className ? ` ${className}` : ""}`}
      style={{ ...masks, "--hour": `rgb(${hour})`, "--land": seen?.land, "--bright": top, "--lamps": light.lamps } as CSSProperties}
      aria-hidden="true"
    >
      {loose && <div className="picture-land" />}
      <div className="picture-paint">
        <img
          ref={image}
          src={crisp || !src2x ? src : src2x}
          width={width}
          height={height}
          alt=""
          draggable={false}
          className={crisp ? "is-crisp" : undefined}
          onLoad={(e) => {
            const found = study(e.currentTarget, width, height, homes);
            setStudied({ src, ...found });
            onReady?.(found.land);
          }}
          onError={onMissing}
        />
      </div>
      <div className="picture-hour" />
      <canvas ref={glass} className="picture-glass" width={width} height={height} />
      <canvas ref={glow} className="picture-glow" width={Math.round(width * GLOW_SCALE)} height={Math.round(height * GLOW_SCALE)} />
    </div>
  );
}
