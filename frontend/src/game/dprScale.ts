import Phaser from "phaser";
import { chooseRenderRatio } from "./config";

/**
 * Backing-store size for a game parented to `el`: its CSS box at the render
 * ratio this display calls for (see RENDER_DPR), rounded up so the canvas
 * always covers its box.
 */
export function backingSize(el: HTMLElement): { width: number; height: number; ratio: number } {
  const ratio = chooseRenderRatio(el.clientWidth, el.clientHeight);
  return { width: Math.ceil(el.clientWidth * ratio), height: Math.ceil(el.clientHeight * ratio), ratio };
}

/**
 * Phaser keeps seven canvas-sized buffers for masks and effects. Nothing here
 * uses them, so six shrink to nothing. (The seventh carries the light map.)
 */
function shrinkUnusedTargets(game: Phaser.Game): void {
  const renderer = game.renderer as Phaser.Renderer.WebGL.WebGLRenderer;
  if (renderer.type !== Phaser.WEBGL) return;
  const utility = renderer.pipelines?.UTILITY_PIPELINE as unknown as Record<string, Phaser.Renderer.WebGL.RenderTarget | undefined> | undefined;
  const targets = [
    (renderer as unknown as { maskTarget?: Phaser.Renderer.WebGL.RenderTarget }).maskTarget,
    (renderer as unknown as { maskSource?: Phaser.Renderer.WebGL.RenderTarget }).maskSource,
    utility?.fullFrame1, utility?.fullFrame2, utility?.halfFrame1, utility?.halfFrame2,
  ];
  for (const t of targets) {
    if (!t) continue;
    t.resize(8, 8);
    t.setAutoResize(false);
  }
}

/**
 * Keep a `Scale.NONE` game's backing store at `parent`'s CSS size × RENDER_DPR
 * (see RENDER_DPR in config.ts), on this display and the next one it is
 * dragged to. Sizes the game as soon as it has a canvas,
 * then on every parent resize (ResizeObserver; window resize as the
 * fallback) — bursts coalesce into one animation frame, zero sizes
 * (display:none, mid-layout) are ignored, and unchanged sizes are skipped.
 * `game.scale.resize` then sets the canvas's CSS box to size × zoom, i.e.
 * back to the parent, and emits the scale RESIZE the scenes refit on.
 *
 * Returns a disposer; call it before `game.destroy()`.
 */
export function installDprScale(game: Phaser.Game, parent: HTMLElement): () => void {
  let raf = 0;
  let disposed = false;
  let trimmed = false;

  const apply = () => {
    raf = 0;
    if (disposed || !game.isBooted || !game.scale?.canvas) return;
    if (!trimmed) { trimmed = true; shrinkUnusedTargets(game); }
    const { width, height, ratio } = backingSize(parent);
    if (width === 0 || height === 0) return;
    const zoom = 1 / ratio;
    if (game.scale.width === width && game.scale.height === height && game.scale.zoom === zoom) return;
    game.scale.zoom = zoom;
    game.scale.resize(width, height);
    // At a ratio of one Phaser takes the canvas's CSS box for granted, and it
    // may still be wearing the size of the last one.
    game.scale.canvas.style.width = `${width * zoom}px`;
    game.scale.canvas.style.height = `${height * zoom}px`;
  };
  const schedule = () => {
    if (disposed || raf) return;
    raf = requestAnimationFrame(apply);
  };

  // Boot is synchronous once the document is ready; otherwise the canvas
  // arrives with the game's READY event.
  if (game.isBooted) apply();
  else game.events.once(Phaser.Core.Events.READY, apply);

  // A new quality tier changes the ratio without changing the box.
  game.events.on("township-remeasure", schedule);
  let observer: ResizeObserver | undefined;
  if (typeof ResizeObserver !== "undefined") {
    observer = new ResizeObserver(schedule);
    observer.observe(parent);
  } else {
    window.addEventListener("resize", schedule);
  }

  return () => {
    disposed = true;
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    observer?.disconnect();
    window.removeEventListener("resize", schedule);
    game.events.off("township-remeasure", schedule);
    game.events.off(Phaser.Core.Events.READY, apply);
  };
}
