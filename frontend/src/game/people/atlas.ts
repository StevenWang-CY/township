/**
 * atlas — one page for everything small.
 *
 * A phone's graphics chip changes texture for a living and hates it, so
 * people, the rings at their feet and their stickers all share a few pages.
 * Pictures are painted the first time they are needed and only their own
 * rectangle is sent across. The canvas stays the original: if the graphics
 * context is lost, Phaser uploads the page again from it.
 */
import Phaser from "phaser";
import { canvasTexture } from "../canvasTexture";

/** Under every device's limit, and never a power of two: Phaser gives those
 *  REPEAT wrap and a chain of mipmaps nobody asked for. */
const PAGE_W = 1008;
const PAGE_H = 1512;
const GAP = 1;

interface Shelf { y: number; h: number; x: number }
interface Page { texture: Phaser.Textures.CanvasTexture; shelves: Shelf[]; bottom: number }

export class PixelAtlas {
  private readonly pages: Page[] = [];
  private readonly frames = new Map<string, Phaser.Textures.Frame>();

  private constructor(private readonly game: Phaser.Game) {}

  static of(scene: Phaser.Scene): PixelAtlas {
    const { registry } = scene.game;
    const known = registry.get("pixel-atlas") as PixelAtlas | undefined;
    if (known) return known;
    const made = new PixelAtlas(scene.game);
    registry.set("pixel-atlas", made);
    return made;
  }

  get(key: string): Phaser.Textures.Frame | undefined { return this.frames.get(key); }

  /** Room for a picture, on whichever page has a shelf of the right height. */
  private place(w: number, h: number): { page: Page; x: number; y: number } {
    for (const page of this.pages) {
      const shelf = page.shelves.find((s) => s.h >= h && s.h <= h * 1.3 + 2 && s.x + w <= PAGE_W);
      if (shelf) {
        const at = { page, x: shelf.x, y: shelf.y };
        shelf.x += w + GAP;
        return at;
      }
      if (page.bottom + h <= PAGE_H) {
        const at = { page, x: 0, y: page.bottom };
        page.shelves.push({ y: page.bottom, h, x: w + GAP });
        page.bottom += h + GAP;
        return at;
      }
    }
    const texture = canvasTexture(this.game, `pixels-${this.pages.length}`, PAGE_W, PAGE_H) as Phaser.Textures.CanvasTexture;
    this.pages.push({ texture, shelves: [], bottom: 0 });
    return this.place(w, h);
  }

  /** Add a strip of equal cells. Names are `key:0`, `key:1`, and so on. */
  strip(key: string, image: ImageData, cells: number): Phaser.Textures.Frame[] {
    const { page, x, y } = this.place(image.width, image.height);
    page.texture.context.putImageData(image, x, y);
    this.upload(page.texture, image, x, y);
    const w = image.width / cells;
    return Array.from({ length: cells }, (_, i) => {
      const name = `${key}:${i}`;
      const frame = page.texture.add(name, 0, x + i * w, y, w, image.height) as Phaser.Textures.Frame;
      this.frames.set(name, frame);
      return frame;
    });
  }

  /** One picture, painted by `draw` on a clean canvas the first time. */
  picture(key: string, w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void): Phaser.Textures.Frame {
    const known = this.frames.get(`${key}:0`);
    if (known) return known;
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d", { willReadFrequently: true }) as CanvasRenderingContext2D;
    draw(ctx);
    return this.strip(key, ctx.getImageData(0, 0, w, h), 1)[0];
  }

  /** Send one rectangle, not the page. */
  private upload(texture: Phaser.Textures.CanvasTexture, image: ImageData, x: number, y: number): void {
    const renderer = this.game.renderer as Phaser.Renderer.WebGL.WebGLRenderer;
    if (renderer.type !== Phaser.WEBGL) return;
    const { gl } = renderer;
    const wrapper = (texture.source[0] as unknown as { glTexture?: { webGLTexture?: WebGLTexture } }).glTexture;
    if (gl.isContextLost() || !wrapper?.webGLTexture) return;
    gl.activeTexture(gl.TEXTURE0);
    const bound = gl.getParameter(gl.TEXTURE_BINDING_2D) as WebGLTexture | null;
    gl.bindTexture(gl.TEXTURE_2D, wrapper.webGLTexture);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, x, y, gl.RGBA, gl.UNSIGNED_BYTE, image);
    gl.bindTexture(gl.TEXTURE_2D, bound);
  }
}
