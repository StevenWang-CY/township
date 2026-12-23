/**
 * captureApi — `window.__town`, the town by remote control.
 *
 * Stills, recordings and the browser tests drive the scene through this one
 * object instead of reaching inside it. Returns the function that removes it.
 */
import type { WeatherKind } from "../../types/messages";
import { WORLD_H, WORLD_W } from "../NavGrid";
import { RENDER_DPR } from "../config";
import type { Season } from "../seasonPalette";
import type { SetWorldTimeOptions, TownScene } from "../TownScene";

function crowdStats(scene: TownScene) {
  const bodies = [...scene.residents.people.values()].map((p) => p.body).filter((b) => b.active);
  const outdoors = bodies.filter((b) => !b.isIndoors());
  const standing = outdoors.filter((b) => !b.isWalking());
  let minPair = Infinity;
  let closest: [string, string] | null = null;
  for (let i = 0; i < standing.length; i++) {
    for (let j = i + 1; j < standing.length; j++) {
      const [a, b] = [standing[i], standing[j]];
      // People in conversation choose their own distance; everyone else
      // keeps to the town's.
      if (scene.staging.together(a.agentId, b.agentId)) continue;
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (d < minPair) { minPair = d; closest = [a.agentId, b.agentId]; }
    }
  }
  const onAsphalt = (moving: boolean) => outdoors
    .filter((b) => b.isWalking() === moving && scene.map.grid.kindAt(b.x, b.y) === "road").map((b) => b.agentId);
  return {
    residents: bodies.length,
    walking: bodies.filter((b) => b.isWalking()).length,
    indoors: bodies.length - outdoors.length,
    held: bodies.filter((b) => b.isHeld()).length,
    minPairDistance: Number.isFinite(minPair) ? Math.round(minPair) : null,
    closestPair: closest,
    /** Residents standing on asphalt (crosswalks excluded). */
    onRoad: onAsphalt(false),
    /** Walkers over asphalt that is not a crossing. */
    jaywalking: onAsphalt(true),
    positions: Object.fromEntries(bodies.map((b) => [b.agentId, { x: Math.round(b.x), y: Math.round(b.y), indoors: b.isIndoors() }])),
  };
}

/** Whoever the staged talk is about, and whether a viewer can see them. */
function onStage(scene: TownScene) {
  const talk = scene.staging.staged();
  if (!talk) return null;
  return {
    id: talk.id, settled: talk.settled,
    people: talk.people.map((id) => scene.agentSprites.get(id)).filter((b) => b !== undefined).map((b) => ({
      id: b.agentId, x: Math.round(b.x), y: Math.round(b.y),
      drawn: b.visible && b.alpha === 1 && !b.isIndoors(),
      seated: b.getManner() === "sit",
      /** How much of their face is behind something, 0..1. */
      behind: scene.sightOf(b).face,
    })),
  };
}

export function installCaptureApi(scene: TownScene): () => void {
  const api = {
    setWorldTime: (h: number, m = 0, opts?: SetWorldTimeOptions) => scene.setWorldTime(h, m, opts ?? {}),
    setWeather: (kind: WeatherKind) => scene.setWeather(kind),
    setSeason: (season: Season) => scene.setSeason(season),
    /** Rest the camera on a point, at a zoom in CSS pixels per texel. */
    panTo: (x: number, y: number, zoom?: number) => frame(x, y, zoom),
    frame: (x: number, y: number, zoom?: number) => frame(x, y, zoom),
    size: (shot: "place" | "group" | "two" | "close") => scene.rig.size(shot),
    setOverviewMode: (on: boolean) => scene.setOverviewMode(on),
    triggerConversation: (a: string, b: string, lines: Array<[string, string]> = []) => {
      scene.handleConversationStarted({ id: "capture", participants: [a, b] });
      for (const [who, text] of lines) scene.showAgentSpeech(who, text);
    },
    endConversation: () => scene.handleConversationEnded("capture"),
    /** Clear the stage: no talk, no words, nobody mid-gesture. */
    clearStage: () => scene.staging.clear(),
    triggerOpinionShift: (agentId: string, optionId: string) => {
      scene.updateAgentOpinion(agentId, optionId);
      scene.playOpinionShiftBeat(agentId);
    },
    keepWord: (from: string | null, to: string, color: string | null) => scene.keepWord(from, to, color),
    triggerNews: () => scene.playNewsBeat(),
    snapshot: () => scene.getReplaySnapshot(),
    stage: () => scene.stageView(),
    mapMode: () => (scene.map.tiled ? "tilemap" as const : "procedural" as const),
    agents: () => [...scene.residents.people.keys()],
    setLabelPolicy: (policy: "quiet" | "all") => scene.setLabelPolicy(policy),
    freeze: () => scene.freeze(),
    lastPaths: () => scene.map.recentPaths.map((r) => ({ from: r.from, path: r.path })),
    pavementAudit: () => scene.map.audit(),
    crowdStats: () => crowdStats(scene),
    onStage: () => onStage(scene),
  };
  function frame(x: number, y: number, zoom?: number): void {
    const css = zoom ?? scene.cameras.main.zoom / RENDER_DPR;
    const still = scene.rig.mode === "still";
    if (still) scene.rig.mode = "story";
    scene.rig.frame({ x: Math.max(0, Math.min(WORLD_W, x)), y: Math.max(0, Math.min(WORLD_H, y)) }, css, { cut: true });
    if (still) scene.rig.mode = "still";
  }
  const hooks = window as unknown as { __town?: typeof api; __townshipScene?: TownScene };
  hooks.__town = api;
  return () => {
    if (hooks.__townshipScene !== scene) return;
    delete hooks.__town;
    delete hooks.__townshipScene;
  };
}

export type TownApi = ReturnType<typeof installCaptureApi>;
