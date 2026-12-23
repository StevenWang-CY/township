/**
 * AtlasMap — the district, painted, with its towns lettered on.
 *
 * The painting and everything known about where the towns stand come from
 * `overworld-sites.json`; what is written on it comes from the replay. While
 * the painting is on its way the names are already in place, and a scenario
 * without a painting still gets its towns, in type.
 */
import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import type { Daylight } from "../../game/town/daylight";
import { useScenario } from "../../hooks/useScenario";
import type { TownId } from "../../types/messages";
import type { Rect } from "./glass";
import type { TownMoment } from "./moments";
import type { OverworldAtlas, OverworldStatus } from "./overworld";
import Picture, { skyOver } from "./Picture";
import TownLabel from "./TownLabel";
import { shortTownName } from "./words";

interface AtlasMapProps {
  status: OverworldStatus;
  moments: Record<TownId, TownMoment>;
  light: Daylight;
  chosen: TownId;
  onChoose: (id: TownId) => void;
  onEnter: (id: TownId) => void;
}

/** From here on the map is dark enough to be lettered in light. */
const DARK = 0.7;
/** Narrower than this, a town has room for its name and nothing else. */
const PEOPLED = 560;

/** Screen pixels per texel for people on a map this wide: always whole ones. */
function figureScale(width: number): number {
  const dpr = window.devicePixelRatio || 1;
  return Math.max(1, Math.round((width / 960) * 1.49 * dpr)) / dpr;
}

/** The share of the map at either side with no town in it: this much, and no
 *  more, may run off the edges of a phone. */
function country({ width, sites }: OverworldAtlas): { left: number; right: number } {
  const share = (px: number) => Math.max(0, Math.min(0.1, px / width - 0.01));
  return {
    left: share(Math.min(...sites.map((s) => s.pad.x))),
    right: share(width - Math.max(...sites.map((s) => s.pad.x + s.pad.w))),
  };
}

/** Open country at this hour, for the ground under light lettering. */
function groundAt(land: string, light: Daylight): string {
  const sky = skyOver(light);
  const rgb = [1, 3, 5].map((i, c) => Math.round(Math.min(255, parseInt(land.slice(i, i + 2), 16) * sky[c] * 0.86)));
  return `rgb(${rgb.join(" ")})`;
}

/** A town's place on the map, as the button that covers it. */
function placeOf({ x, y, w, h }: Rect, { width, height }: OverworldAtlas): CSSProperties {
  return {
    left: `${((x + w / 2) / width) * 100}%`,
    top: `${(y / height) * 100}%`,
    width: `${(w / width) * 100}%`,
    // Padding is measured against the map's width, so the button is exactly
    // as tall as the painted town it covers.
    paddingTop: `${(h / width) * 100}%`,
  };
}

export default function AtlasMap({ status, moments, light, chosen, onChoose, onEnter }: AtlasMapProps) {
  const { scenario, townMeta } = useScenario();
  const panel = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [missing, setMissing] = useState(false);
  const [land, setLand] = useState<string | null>(null);
  const atlas = status.state === "ready" ? status.atlas : null;
  const homes = useMemo(() => (atlas?.sites ?? []).map((s) => s.pad), [atlas]);
  const spare = useMemo(() => (atlas ? country(atlas) : { left: 0, right: 0 }), [atlas]);

  useEffect(() => {
    const node = panel.current;
    if (!node) return;
    const observer = new ResizeObserver(() => setWidth(node.clientWidth));
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const places = useMemo(() => new Map((atlas?.sites ?? []).map((s) => [s.id, placeOf(s.pad, atlas as OverworldAtlas)])), [atlas]);

  const painted = status.state !== "missing" && !missing;
  const label = (id: TownId) => {
    const meta = townMeta(id);
    const roomy = !painted || width >= PEOPLED;
    return (
      <TownLabel
        key={id}
        place={painted ? places.get(id) : undefined}
        meta={meta}
        name={roomy ? meta.name : shortTownName(meta.name)}
        moment={moments[id]}
        chosen={id === chosen}
        figures={painted && roomy ? figureScale(width) : 0}
        width={width}
        onChoose={onChoose}
        onEnter={onEnter}
      />
    );
  };

  if (!painted) {
    return (
      <div className="atlas-unpainted">
        <p className="prose prose--told">Nobody has painted this map yet. The towns on it are open all the same.</p>
        <div>{scenario.towns.map((t) => label(t.id))}</div>
      </div>
    );
  }

  const dark = light.lamps > DARK;
  return (
    <div
      ref={panel}
      className={`atlas-panel${dark ? " atlas-panel--dark" : ""}`}
      style={{
        "--ratio": (atlas?.width ?? 960) / (atlas?.height ?? 608),
        "--off-left": spare.left,
        "--off-right": spare.right,
        ...(dark && land && { "--ground": groundAt(land, light) }),
      } as CSSProperties}
      aria-busy={!atlas}
    >
      {atlas && (
        <>
          <Picture
            src={atlas.imageUrl}
            src2x={atlas.image2xUrl}
            width={atlas.width}
            height={atlas.height}
            light={light}
            homes={homes}
            loose
            onReady={setLand}
            onMissing={() => setMissing(true)}
          />
          {atlas.sites.map((site) => label(site.id))}
        </>
      )}
    </div>
  );
}
