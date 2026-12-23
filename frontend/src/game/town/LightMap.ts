/**
 * LightMap — the light that falls on the ground and the walls.
 *
 * One texture covers the land at reduced resolution and holds the light: the
 * hour's own colour everywhere, a soft pool under every lit lamp, a spill
 * below every lit window. It is redrawn only when the light changes and laid
 * over the ground as a single quad, beneath the people.
 *
 *   WebGL : out = 2 x light x scene, so 0.5 is neutral and a lamp or a golden
 *           hour can lift the ground above its daylight colour;
 *   Canvas: out = light x scene, the same numbers clamped at daylight.
 *
 * Gradients reach zero in both value and slope at the rim and carry half a
 * level of noise: no edge, no band and no checkerboard at any zoom. By plain
 * day the quad is hidden and costs nothing.
 */
import Phaser from "phaser";
import type { Rect } from "../NavGrid";
import type { Rgb } from "./daylight";
import { canvasTexture } from "../canvasTexture";

export interface Light {
  /** `pool` is a round pool; `window` is thrown forward from a pane. */
  kind: "pool" | "window";
  x: number;
  y: number;
  rx: number;
  ry: number;
  color: number;
  power: number;
  flicker: number;
  /** 0..1: this light's own switch, on top of the hour's level. */
  on: number;
  seed: number;
  /** What is left of its power beside its neighbours. Kept by the map. */
  share: number;
}

/** Flames tremble a few times a second; redrawing faster buys nothing. */
const FLICKER_HZ = 9;

type BlendHost = Phaser.Renderer.WebGL.WebGLRenderer & { townshipModulate?: number };

function gradient(scene: Phaser.Scene, kind: Light["kind"], bake: number | null): string {
  const key = `light-${kind}${bake === null ? "" : `-${bake.toString(16)}`}`;
  if (scene.textures.exists(key)) return key;
  // Never a power of two: Phaser gives those REPEAT wrap, which bleeds.
  const n = kind === "pool" ? 126 : 94;
  const canvas = canvasTexture(scene, key, n, n);
  if (!canvas) return "__WHITE";
  const image = canvas.context.createImageData(n, n);
  const [r, g, b] = bake === null ? [255, 255, 255] : [bake >> 16, (bake >> 8) & 255, bake & 255];
  let seed = 7;
  for (let y = 0, i = 0; y < n; y++) {
    for (let x = 0; x < n; x++, i += 4) {
      const u = (x + 0.5) / n;
      const v = (y + 0.5) / n;
      let a: number;
      if (kind === "pool") a = Math.max(0, 1 - 4 * ((u - 0.5) ** 2 + (v - 0.5) ** 2)) ** 2;
      else {
        const e = Math.abs(u - 0.5) / (0.24 + 0.24 * v);
        a = e >= 1 ? 0 : (1 - e * e) ** 2 * Math.min(1, v * 7) * (1 - v) ** 1.6;
      }
      seed = (seed * 16807) % 2147483647;
      image.data[i] = r;
      image.data[i + 1] = g;
      image.data[i + 2] = b;
      image.data[i + 3] = a * 255 + seed / 2147483647 - 0.5;
    }
  }
  canvas.context.putImageData(image, 0, 0);
  canvas.refresh();
  canvas.setFilter(Phaser.Textures.FilterMode.LINEAR);
  return key;
}

/** The soft disc also serves glows drawn straight onto the scene. */
export function glowTexture(scene: Phaser.Scene): string {
  return gradient(scene, "pool", null);
}

export class LightMap {
  readonly lights = new Set<Light>();
  private readonly webgl: boolean;
  /** Buffer value of plain daylight. */
  private readonly unit: number;
  private readonly key: string;
  private readonly buffer: Phaser.Textures.DynamicTexture | null;
  private readonly base: Phaser.GameObjects.Rectangle;
  private readonly stamp: Phaser.GameObjects.Image;
  private readonly quad: Phaser.GameObjects.Image;
  private ambient: Rgb = [1, 1, 1];
  private level = 0;
  private scale = 0.5;
  private dirty = true;
  private crowded = true;
  private beat = -1;
  private serial = 0;
  private readonly onRestore = () => { this.dirty = true; };

  constructor(private readonly scene: Phaser.Scene, private readonly land: Rect, depth: number) {
    const renderer = scene.game.renderer as BlendHost;
    this.webgl = renderer.type === Phaser.WEBGL;
    this.unit = this.webgl ? 0.5 : 1;
    this.key = `light-map-${Phaser.Math.RND.uuid()}`;
    this.buffer = scene.textures.addDynamicTexture(this.key, 2, 2);
    // Drawn into the buffer, never onto the stage. The base must be opaque:
    // Phaser's ADD only accumulates over a destination whose alpha is one.
    this.base = scene.add.rectangle(0, 0, 2, 2, 0xffffff).setOrigin(0);
    this.stamp = scene.add.image(0, 0, glowTexture(scene)).setBlendMode(Phaser.BlendModes.ADD);
    this.base.removeFromDisplayList();
    this.stamp.removeFromDisplayList();
    if (this.webgl && renderer.townshipModulate === undefined) {
      const gl = renderer.gl;
      renderer.townshipModulate = renderer.addBlendMode([gl.DST_COLOR, gl.SRC_COLOR], gl.FUNC_ADD);
    }
    this.quad = scene.add
      .image(land.x, land.y, this.key)
      .setOrigin(0)
      .setDepth(depth)
      .setVisible(false)
      .setBlendMode(this.webgl ? (renderer.townshipModulate as number) : Phaser.BlendModes.MULTIPLY);
    this.setScale(0.5);
    if (this.webgl) renderer.on(Phaser.Renderer.Events.RESTORE_WEBGL, this.onRestore);
  }

  /** Buffer resolution: 0.5 normally, 0.25 on a device that is struggling. */
  setScale(scale: number): void {
    this.scale = scale;
    const w = Math.round(this.land.w * scale);
    const h = Math.round(this.land.h * scale);
    if (!this.buffer) return;
    // Typed read-only, but it is the switch that lets the target follow setSize.
    const target = this.buffer.renderTarget as { autoResize: boolean } | null;
    if (target) target.autoResize = true;
    this.buffer.setSize(w, h);
    // pixelArt makes every texture NEAREST, and a resize makes a new one.
    this.buffer.setFilter(Phaser.Textures.FilterMode.LINEAR);
    this.base.setSize(w, h);
    this.quad.setTexture(this.key).setOrigin(0).setScale(1 / scale);
    this.dirty = true;
  }

  add(light: Partial<Light> & Pick<Light, "x" | "y">): Light {
    const made: Light = {
      kind: "pool", rx: 72, ry: 46, color: 0xffa648, power: 0.7, flicker: 0, on: 1, share: 1,
      seed: (this.serial++ * 1.7) % 100, ...light,
    };
    this.lights.add(made);
    this.dirty = this.crowded = true;
    return made;
  }

  remove(light: Light): void {
    if (this.lights.delete(light)) this.dirty = this.crowded = true;
  }

  /**
   * Two lamps side by side light a street evenly; they do not make it twice
   * as bright as day. Each gives up what its neighbours already give.
   */
  private spread(): void {
    this.crowded = false;
    const all = [...this.lights];
    const heart = (l: Light) => (l.kind === "window" ? l.y + l.ry * 0.5 : l.y);
    for (const l of all) {
      let around = 0;
      for (const o of all) {
        if (o === l) continue;
        const d = 1 - ((l.x - o.x) / o.rx) ** 2 - ((heart(l) - heart(o)) / o.ry) ** 2;
        if (d > 0) around += d * d * (o.power / l.power);
      }
      l.share = 1 / (1 + around);
    }
  }

  /** The lights moved or changed (a window switched on, a passing car). */
  touch(): void { this.dirty = true; }

  set(ambient: Rgb, level: number): void {
    this.ambient = ambient;
    this.level = level;
    this.dirty = true;
    this.quad.setVisible(level > 0 || ambient.some((v) => Math.abs(v - 1) > 0.004));
  }

  /**
   * Lamplight reaching a point, 0..1 of a full pool, and which way it comes
   * from. What the ground texture shows, asked from the CPU for one body.
   */
  reach(x: number, y: number): { glow: number; from: -1 | 1 } {
    let glow = 0;
    let best = 0;
    let from: -1 | 1 = 1;
    if (this.level > 0) {
      if (this.crowded) this.spread();
      for (const l of this.lights) {
        if (l.kind !== "pool" || l.on <= 0) continue;
        const dx = (x - l.x) / l.rx;
        const dy = (y - l.y) / l.ry;
        const d = 1 - dx * dx - dy * dy;
        if (d <= 0) continue;
        const g = d * d * l.power * l.on * l.share;
        glow += g;
        if (g > best) { best = g; from = l.x >= x ? 1 : -1; }
      }
    }
    return { glow: Math.min(1, glow * this.level), from };
  }

  /** Redraw if needed. Call from the scene's update, before it renders. */
  update(time: number): void {
    const buffer = this.buffer;
    if (!buffer || !this.quad.visible) return;
    const beat = Math.floor((time / 1000) * FLICKER_HZ);
    if (!this.dirty) {
      if (beat === this.beat || this.level <= 0) return;
      let trembling = false;
      for (const l of this.lights) if (l.flicker > 0 && l.on > 0) { trembling = true; break; }
      if (!trembling) return;
    }
    this.beat = beat;
    this.dirty = false;
    if (this.crowded) this.spread();
    const channel = (v: number) => Math.round(Math.max(0, Math.min(1, v * this.unit)) * 255);
    const ground = Phaser.Display.Color.GetColor(channel(this.ambient[0]), channel(this.ambient[1]), channel(this.ambient[2]));
    // One begin/end per redraw: each pair costs two framebuffer switches.
    buffer.beginDraw();
    buffer.batchDraw(this.base.setFillStyle(ground), 0, 0);
    if (this.level > 0) {
      for (const l of this.lights) {
        if (l.on <= 0) continue;
        const tremble = l.flicker > 0
          ? 1 - l.flicker * (0.5 + 0.5 * Math.sin(beat * 0.9 + l.seed) * Math.sin(beat * 0.37 + l.seed * 2))
          : 1;
        this.stamp
          .setTexture(gradient(this.scene, l.kind, this.webgl ? null : l.color))
          .setOrigin(0.5, l.kind === "window" ? 0 : 0.5)
          .setTint(l.color)
          .setAlpha(Math.min(1, l.power * l.share * l.on * this.level * this.unit * tremble))
          .setDisplaySize(l.rx * 2 * this.scale, l.ry * 2 * this.scale);
        buffer.batchDraw(this.stamp, (l.x - this.land.x) * this.scale, (l.y - this.land.y) * this.scale);
      }
    }
    // The copy into the texture uses whichever blend mode came last; left on
    // ADD it would pile every redraw onto the one before.
    if (this.webgl) (this.scene.game.renderer as BlendHost).setBlendMode(Phaser.BlendModes.NORMAL);
    buffer.endDraw();
  }

  destroy(): void {
    const renderer = this.scene.game?.renderer;
    if (this.webgl && renderer) renderer.off(Phaser.Renderer.Events.RESTORE_WEBGL, this.onRestore);
    this.lights.clear();
    this.base.destroy();
    this.stamp.destroy();
    this.quad.destroy();
    if (this.scene.textures?.exists(this.key)) this.scene.textures.remove(this.key);
  }
}
