/**
 * canvasTexture — a picture painted in code, for the game to show.
 *
 * Phaser's own canvases live on the graphics card. What is painted there has
 * to be fetched back before it can become a texture, and Safari stops for a
 * few milliseconds each time: with the few hundred small pictures a town is
 * made of, a phone stood still for more than a second. These live in memory,
 * where they are painted, read and sent across without a wait.
 */
import type Phaser from "phaser";

/** A clean canvas under this name, or null if the name is taken. Call
 *  `refresh()` once it is painted. */
export function canvasTexture({ textures }: { textures: Phaser.Textures.TextureManager }, key: string, w: number, h: number): Phaser.Textures.CanvasTexture | null {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  // Decided by whoever asks for the context first.
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (ctx) ctx.imageSmoothingEnabled = false;
  return textures.addCanvas(key, canvas);
}
