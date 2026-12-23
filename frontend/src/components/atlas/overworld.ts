/**
 * overworld — the painted district, and where its towns stand in it.
 *
 * `scripts/mapgen/overworld.py` paints one per scenario and writes
 * `overworld-sites.json` beside it: a rectangle for every town and, where the
 * painter has drawn them, the ways between. This reads that document, checks
 * it, and keeps it for the visit. Without a sound one there is no map, and
 * the page falls back to its towns by name.
 */
import { useEffect, useMemo, useState } from "react";
import type { ResolvedTownMeta } from "../../hooks/useScenario";
import { appUrl } from "../../lib/assetUrl";
import type { TownId } from "../../types/messages";
import type { Rect } from "./glass";

export type AtlasPoint = [x: number, y: number];

interface AtlasSiteRecord {
  id: TownId;
  /** The painted town, in the painting's own pixels. */
  pad: Rect;
}

interface AtlasRoute {
  between: [TownId, TownId];
  kind: "rail" | "road";
  line: AtlasPoint[];
}

export interface OverworldAtlas {
  width: number;
  height: number;
  imageUrl: string;
  image2xUrl: string | null;
  sites: AtlasSiteRecord[];
  routes: AtlasRoute[];
}

export type OverworldStatus =
  | { state: "loading" }
  | { state: "ready"; atlas: OverworldAtlas }
  | { state: "missing" };

type Loose = Record<string, unknown>;
const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const loose = (v: unknown): Loose => (typeof v === "object" && v !== null ? (v as Loose) : {});

function parsePad(raw: unknown, tile: number): Rect | null {
  const { x, y, w, h } = loose(raw);
  if (!isNum(x) || !isNum(y) || !isNum(w) || !isNum(h) || w <= 0 || h <= 0) return null;
  return { x: x * tile, y: y * tile, w: w * tile, h: h * tile };
}

function parseRoute(raw: unknown, townIds: string[]): AtlasRoute | null {
  const { between, kind, line } = loose(raw);
  if (!Array.isArray(between) || between.length !== 2 || !between.every((t) => townIds.includes(t as string)) || !Array.isArray(line)) return null;
  const points = line.filter((p): p is AtlasPoint => Array.isArray(p) && isNum(p[0]) && isNum(p[1]));
  return points.length < 2 ? null : { between: [between[0], between[1]], kind: kind === "rail" ? "rail" : "road", line: points };
}

/** Null unless the painting's size is known and every town has its place. */
export function parseOverworldAtlas(payload: unknown, scenarioId: string, townIds: string[]): OverworldAtlas | null {
  const data = loose(payload);
  const image = loose(data.image);
  if (typeof image.path !== "string" || !isNum(image.width) || !isNum(image.height) || image.width <= 0 || image.height <= 0) return null;
  const tile = isNum(image.tile) && image.tile > 0 ? image.tile : 16;
  const asset = (p: unknown) => (typeof p === "string" && p ? appUrl(`assets/maps/${scenarioId}/${p}`) : null);
  const sites = (Array.isArray(data.sites) ? data.sites : []).flatMap((raw): AtlasSiteRecord[] => {
    const site = loose(raw);
    const pad = parsePad(site.pad, tile);
    return typeof site.id === "string" && townIds.includes(site.id) && pad ? [{ id: site.id, pad }] : [];
  });
  if (townIds.length === 0 || !townIds.every((id) => sites.some((s) => s.id === id))) return null;
  return {
    width: image.width,
    height: image.height,
    imageUrl: asset(image.path) as string,
    image2xUrl: asset(image.path2x),
    // The scenario's own order is the order people meet its towns in.
    sites: townIds.map((id) => sites.find((s) => s.id === id) as AtlasSiteRecord),
    routes: (Array.isArray(data.routes) ? data.routes : []).flatMap((raw) => parseRoute(raw, townIds) ?? []),
  };
}

const charted = new Map<string, OverworldAtlas | null>();

/** The scenario's map, fetched once a visit. */
export function useOverworldAtlas(scenarioId: string, townIds: string[]): OverworldStatus {
  const key = [scenarioId, ...townIds].join("|");
  const [, arrived] = useState(0);
  useEffect(() => {
    if (charted.has(key)) return;
    let here = true;
    const [scenario, ...towns] = key.split("|");
    fetch(appUrl(`assets/maps/${scenario}/overworld-sites.json`))
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null)
      .then((payload) => {
        charted.set(key, parseOverworldAtlas(payload, scenario, towns));
        if (here) arrived((n) => n + 1);
      });
    return () => { here = false; };
  }, [key]);
  const atlas = charted.get(key);
  return useMemo(() => {
    if (atlas === undefined) return { state: "loading" };
    return atlas ? { state: "ready", atlas } : { state: "missing" };
  }, [atlas]);
}

/** Where a town's view is kept, at its own size and at twice that. */
export function postcardView(meta: ResolvedTownMeta): { src: string; src2x: string } | null {
  const src = meta.postcardPath && appUrl(meta.postcardPath);
  return src ? { src, src2x: src.replace(/\.png$/, "@2x.png") } : null;
}

/** Have a painting ready before anyone turns to it. */
export function fetchPainting(url: string): void {
  const image = new Image();
  image.fetchPriority = "low";
  image.src = url;
}
