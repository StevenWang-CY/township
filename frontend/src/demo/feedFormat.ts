/**
 * How a recording is staged for the browser.
 *
 * A campaign is megabytes; the first day is a hundred kilobytes. Each
 * recording is therefore staged as an index and one file per day, so the town
 * is alive as soon as day one arrives and the rest follows while it plays.
 * `scripts/stage-demo.mjs` writes these; `useDemoFeed` reads them.
 *
 *   demo/manifest.json                      DemoManifest (demoMode.ts)
 *   demo/<scenario>--<feed>.index.json      FeedIndex
 *   demo/<scenario>--<feed>.d00.json ...    FeedChunk
 *   demo/<scenario>--<feed>.story.<town>.json   TownStory (lib/story/types)
 *   demo/<scenario>--<feed>.json            the whole recording, for tools
 */
import type { AgentState, SimulationEvent } from "../types/messages";

export interface FeedIndex {
  version: 1;
  scenario: string;
  feed: string;
  /** Total events across every chunk. */
  events: number;
  /** In order, tiling [0, events) without gaps. */
  chunks: FeedChunkInfo[];
  /** Everyone in the run, exactly as `simulation_started` carries them. */
  roster: AgentState[];
  /** Index of the first spoken line, or -1. */
  firstLine: number;
  /** Staged story files by town id. A recording without a cut has none and
   *  plays straight through. */
  stories: Record<string, string>;
  /** Residents whose own stories give them no vote. Left out when there are
   *  none; a recording made before runs knew may hold a ballot for them. */
  cannotVote?: string[];
}

export interface FeedChunkInfo {
  file: string;
  from: number;
  to: number;
  /** Campaign day, or null for a recording without a calendar. */
  day: number | null;
  date: string | null;
  bytes: number;
}

export type FeedChunk = SimulationEvent[];
