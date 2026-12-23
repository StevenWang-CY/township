/**
 * lamps — the windows of a painting, lit.
 *
 * Every pane is repainted where it stands, and each lit window spills a
 * little light into the street. Canvas code.
 */
import { fnv1a } from "../../lib/hash";
import type { Rect, Window } from "./glass";

/** The glow is soft; a quarter of the painting's size holds all of it. */
export const GLOW_SCALE = 0.25;

interface Panels { panes: CanvasRenderingContext2D; glow: CanvasRenderingContext2D }

let stamp: HTMLCanvasElement | null = null;

/** One soft round of lamplight, to be laid down wherever a window is on. */
function glowStamp(): HTMLCanvasElement {
  if (stamp) return stamp;
  stamp = document.createElement("canvas");
  stamp.width = stamp.height = 64;
  const ctx = stamp.getContext("2d") as CanvasRenderingContext2D;
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, "rgba(255, 190, 108, 0.9)");
  g.addColorStop(0.35, "rgba(255, 176, 92, 0.36)");
  g.addColorStop(1, "rgba(255, 160, 80, 0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  return stamp;
}

/** How far on a window is once the lamps are at `lamps`: somebody is always
 *  first to switch on, and somebody always last. */
export function lit(window: Pick<Window, "x" | "y">, lamps: number): number {
  const at = 0.08 + ((fnv1a(`${window.x}|${window.y}`) % 1000) / 1000) * 0.55;
  return Math.max(0, Math.min(1, (lamps - at) / 0.12));
}

export function paintLamps(
  { panes, glow }: Panels, windows: readonly Window[], homes: readonly Rect[], lamps: number, width: number, height: number,
): void {
  panes.clearRect(0, 0, width, height);
  glow.setTransform(1, 0, 0, 1, 0, 0);
  glow.clearRect(0, 0, glow.canvas.width, glow.canvas.height);
  if (lamps <= 0) return;
  const light = glowStamp();
  glow.setTransform(GLOW_SCALE, 0, 0, GLOW_SCALE, 0, 0);
  glow.globalCompositeOperation = "lighter";
  glow.globalAlpha = 0.2 * lamps;
  for (const h of homes) glow.drawImage(light, h.x - h.w * 0.2, h.y + h.h * 0.1, h.w * 1.4, h.h * 1.3);
  for (const w of windows) {
    const on = lit(w, lamps);
    if (on <= 0) continue;
    panes.globalAlpha = on;
    for (const pane of w.panes) {
      pane.cells.forEach((cell, i) => {
        panes.fillStyle = pane.lit[i];
        panes.fillRect(cell % width, Math.floor(cell / width), 1, 1);
      });
    }
    const across = 22 + w.w * 0.62;
    const down = 24 + w.h * 0.62;
    glow.globalAlpha = 0.5 * on;
    glow.drawImage(light, w.x + w.w / 2 - across, w.y + w.h * 0.66 - down, across * 2, down * 2);
  }
}
