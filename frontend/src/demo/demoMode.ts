/* ── Demo mode ───────────────────────────────────────────────
 *
 * VITE_DEMO_MODE=1 (the `npm run demo:build` flag) turns the app into the
 * zero-backend replay player deployed to GitHub Pages: the WebSocket provider
 * is swapped for a recorded event feed, backend-only affordances (chat send,
 * mic, TTS, God's View injection, Start Simulation) become gentle pointers at
 * the local zero-key install, and the river at the foot of the town drives playback.
 *
 * Everything demo-specific keys off this ONE flag so tree-shaken production
 * builds carry no demo chrome.
 * ─────────────────────────────────────────────────────────── */

import { appUrl } from "../lib/assetUrl";

export const DEMO_MODE = import.meta.env.VITE_DEMO_MODE === "1";

export const REPO_URL = "https://github.com/StevenWang-CY/township";

/** URL of a staged demo file (see frontend/scripts/stage-demo.mjs). */
export function demoUrl(file: string): string {
  return appUrl(`demo/${file}`);
}

/** One staged recording of a scenario (stage-demo.mjs, from demo/manifest.json). */
export interface DemoFeedInfo {
  id: string;
  /** Staged file name under demo/ (e.g. "nj11-2026--campaign.json"). */
  file: string;
  label: string;
  flagship: boolean;
  events: number;
  bytes: number;
}

/** Manifest written by stage-demo.mjs listing every staged scenario and,
 *  per scenario, every recording it ships (older manifests carry none). */
export interface DemoManifest {
  default: string;
  scenarios: string[];
  feeds?: Record<string, DemoFeedInfo[]>;
  /** The towns of each scenario. */
  towns?: Record<string, string[]>;
}

/** `?feed=<id>` runtime override (validated to a safe slug). */
export function requestedFeedId(): string | null {
  try {
    const q = new URLSearchParams(window.location.search).get("feed");
    return q && /^[a-z0-9][a-z0-9-]{0,39}$/.test(q) ? q : null;
  } catch {
    return null;
  }
}

/** The recording to play for a scenario: the URL's pick when staged, else
 *  the flagship, else the first; null when the manifest predates feeds (the
 *  player then loads the classic <id>.json). */
export function resolveDemoFeed(manifest: DemoManifest, scenarioId: string): DemoFeedInfo | null {
  const feeds = manifest.feeds?.[scenarioId] ?? [];
  if (feeds.length === 0) return null;
  const wanted = requestedFeedId();
  return feeds.find((f) => f.id === wanted) ?? feeds.find((f) => f.flagship) ?? feeds[0];
}

/** `?scenario=<id>` runtime override (validated to a safe slug). */
export function requestedScenarioId(): string | null {
  try {
    const q = new URLSearchParams(window.location.search).get("scenario");
    return q && /^[a-zA-Z0-9_-]+$/.test(q) ? q : null;
  } catch {
    return null;
  }
}

/** The town an address like `#/town/harlow-crossing` leads to. */
function requestedTown(): string | null {
  return /^#\/town\/([a-z0-9-]+)/.exec(window.location.hash)?.[1] ?? null;
}

/** The scenario to play: the one the address names, else the one its town is
 *  in, else the default. */
export function resolveDemoScenarioId(manifest: DemoManifest): string {
  const wanted = requestedScenarioId();
  if (wanted && manifest.scenarios.includes(wanted)) return wanted;
  const town = requestedTown();
  const home = [manifest.default, ...manifest.scenarios].find((id) => town && manifest.towns?.[id]?.includes(town));
  return home ?? manifest.default;
}

/** Say in the address which scenario this is, for a reload or a shared link. */
export function nameScenario(id: string): void {
  const url = new URL(window.location.href);
  url.searchParams.set("scenario", id);
  window.history.replaceState(window.history.state, "", url);
}
