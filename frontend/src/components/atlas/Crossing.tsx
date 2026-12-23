/**
 * Crossing — the corner of the map a journey crosses.
 *
 * Both towns with some country around them, cut loose from the rest of the
 * painting, and the way between them drawn in pen as it is travelled.
 */
import { useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import type { Daylight } from "../../game/town/daylight";
import type { TownId } from "../../types/messages";
import { washMask } from "./edge";
import type { Rect } from "./glass";
import type { OverworldAtlas } from "./overworld";
import Picture from "./Picture";
import { wayBetween } from "./route";
import Vehicle from "./Vehicle";

/** Land to see around the two towns, and how much wider than tall the picture
 *  may be when the way runs up and down. */
const AROUND = 90;
const SQUARISH = 1.4;
/** Below this scale the pen stops shrinking with the map. */
const PEN = 0.8;

const within = (v: number, low: number, high: number) => Math.max(low, Math.min(high, v));

/** The corner of the map the journey crosses: which part of the painting, how
 *  large, never showing where the painting stops. */
function cornerOf(seen: Rect, atlas: OverworldAtlas, room: { w: number; h: number }) {
  // Both towns with land around them, and no closer than the paint can stand.
  const scale = within(Math.min((room.w * 0.88) / (seen.w + 60), (room.h * 0.9) / (seen.h + 30)), 0.36, 2);
  const h = Math.min(room.h, atlas.height * scale);
  const w = Math.min(room.w, atlas.width * scale, Math.max(seen.w * scale + AROUND * 2, h * SQUARISH));
  return {
    scale, w, h,
    x: within((seen.x + seen.w / 2) * scale - w / 2, 0, atlas.width * scale - w),
    y: within((seen.y + seen.h / 2) * scale - h / 2, 0, atlas.height * scale - h),
  };
}

interface CrossingProps {
  atlas: OverworldAtlas;
  /** Null when there is no town to come from: the map, and nothing crossing it. */
  from: TownId | null;
  to: TownId;
  /** 0 setting out, 1 arrived. */
  progress: number;
  light: Daylight;
}

export default function Crossing({ atlas, from, to, progress, light }: CrossingProps) {
  const frame = useRef<HTMLDivElement>(null);
  const line = useRef<SVGPathElement>(null);
  const [room, setRoom] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const el = frame.current;
    if (el) setRoom({ w: el.clientWidth, h: el.clientHeight });
  }, []);

  const way = useMemo(() => (from ? wayBetween(atlas, from, to) : null), [atlas, from, to]);
  const homes = useMemo(() => atlas.sites.map((s) => s.pad), [atlas]);
  const { scale, w, h, x, y } = useMemo(
    () => cornerOf(way?.bounds ?? homes[atlas.sites.findIndex((s) => s.id === to)], atlas, room), [way, homes, atlas, to, room],
  );
  const pen = Math.max(1, PEN / scale);
  const edge = useMemo(() => {
    if (room.w === 0) return undefined;
    // A small picture has a thin margin, or there is nothing left of it.
    const k = within(Math.min(w / 800, h / 420), 0.3, 1);
    return washMask({ width: w, height: h, inset: 24 * k, rough: 18 * k, soft: 12 * k, dry: 5 * k, corner: 90 * k, seed: 23 });
  }, [room, w, h]);

  return (
    <div ref={frame} className="travel-frame" aria-hidden="true">
      {room.w > 0 && (
        <div className="travel-view" style={{ width: w, height: h, "--edge": edge } as CSSProperties}>
          <div className="travel-map" style={{ left: -x, top: -y, width: atlas.width * scale, height: atlas.height * scale }}>
            <Picture src={atlas.imageUrl} src2x={atlas.image2xUrl} width={atlas.width} height={atlas.height} light={light} homes={homes} />
            {way && (
              <svg className="travel-way" viewBox={`0 0 ${atlas.width} ${atlas.height}`} style={{ "--pen": pen } as CSSProperties}>
                <path className="travel-way-bed" d={way.d} />
                <path className="travel-way-ahead" d={way.d} />
                <path ref={line} className="travel-way-done" d={way.d} pathLength={1} style={{ strokeDashoffset: 1 - progress }} />
                <Vehicle kind={way.kind} line={line} progress={progress} size={pen} />
              </svg>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
