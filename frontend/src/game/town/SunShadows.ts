/**
 * SunShadows — everything outdoors casts one.
 *
 * A shadow is the thing's own current picture, flattened onto the ground and
 * sheared away from the sun. Phaser has no shear, but any 2x2 matrix is a
 * rotation, a scale and a rotation: the layer carries the first two and each
 * silhouette the third, so every shadow lies exactly right.
 *
 * They are drawn together into one picture of the ground at the size of the
 * art's own pixels, so a shadow has the same grain as whatever casts it, two
 * that cross are no darker than one, and none of them climbs a wall.
 */
import Phaser from "phaser";
import { WORLD_H, WORLD_W } from "../NavGrid";
import type { SunCast } from "./daylight";

type Caster = Phaser.GameObjects.Image | Phaser.GameObjects.Sprite;
export interface Cast { image: Caster; x: number; y: number }

const INK = 0x34283a;
/** A walker moves a pixel in this time; the ground need not hurry. */
const EVERY_MS = 32;
/** How far past the map a shadow may still fall. */
const PAD = 48;

export class SunShadows {
  private readonly layer: Phaser.GameObjects.Container;
  private readonly pool: Phaser.GameObjects.Image[] = [];
  private readonly planted = new Map<Caster, { shade: Phaser.GameObjects.Image; x: number; y: number }>();
  private readonly buffer: Phaser.Textures.DynamicTexture | null;
  private readonly key: string;
  private readonly quad: Phaser.GameObjects.Image;
  private walls?: Phaser.GameObjects.Image;
  private turn = 0;
  /** Inverse of the layer's own rotation and scale, row major. */
  private inverse: readonly [number, number, number, number] = [1, 0, 0, 1];
  private strength = 0;
  private dirty = true;
  private last = "";
  private drawnAt = -Infinity;
  private readonly onRestore = () => { this.dirty = true; };

  constructor(private readonly scene: Phaser.Scene, depth: number) {
    this.layer = scene.add.container(0, 0);
    this.layer.removeFromDisplayList();
    this.key = `shadows-${Phaser.Math.RND.uuid()}`;
    // Flat colour needs a shader; without one the ground stays plain.
    const webgl = scene.game.renderer.type === Phaser.WEBGL;
    this.buffer = webgl ? scene.textures.addDynamicTexture(this.key, WORLD_W + PAD * 2, WORLD_H + PAD * 2) : null;
    this.quad = scene.add.image(-PAD, -PAD, this.buffer ? this.key : "__DEFAULT").setOrigin(0).setDepth(depth).setVisible(false);
    if (webgl) (scene.game.renderer as Phaser.Renderer.WebGL.WebGLRenderer).on(Phaser.Renderer.Events.RESTORE_WEBGL, this.onRestore);
  }

  /** A picture of every wall: shadows stop at the foot of one. */
  setWalls(texture: string | null): void {
    this.walls?.destroy();
    this.walls = undefined;
    if (texture) {
      this.walls = this.scene.add.image(0, 0, texture).setOrigin(0).setBlendMode(Phaser.BlendModes.ERASE);
      this.walls.removeFromDisplayList();
    }
    this.dirty = true;
  }

  /** Aim the shadows for the hour. Zero strength (night, rain) hides them. */
  aim(cast: SunCast, strength: number): void {
    this.strength = strength;
    this.quad.setVisible(strength > 0.01 && this.buffer !== null).setAlpha(strength);
    // A point `h` px above the feet lands at (skew h, -length h): in sprite
    // space (y down) that is the matrix [1 -skew; 0 length]. Decompose it.
    const e = (1 + cast.length) / 2;
    const f = (1 - cast.length) / 2;
    const g = -cast.skew / 2;
    const h = cast.skew / 2;
    const q = Math.hypot(e, h);
    const r = Math.hypot(f, g);
    const sx = q + r;
    const sy = q - r;
    const a1 = Math.atan2(g, f);
    const a2 = Math.atan2(h, e);
    const outer = (a2 + a1) / 2;
    this.turn = (a2 - a1) / 2;
    this.layer.setRotation(outer).setScale(sx, sy);
    const cos = Math.cos(outer);
    const sin = Math.sin(outer);
    this.inverse = [cos / sx, sin / sx, -sin / sy, cos / sy];
    for (const p of this.planted.values()) this.lay(p.shade, p.x, p.y);
    this.dirty = true;
  }

  private shade(): Phaser.GameObjects.Image {
    const s = this.scene.add.image(0, 0, "__WHITE").setTintFill(INK);
    this.layer.add(s);
    return s;
  }

  private lay(s: Phaser.GameObjects.Image, x: number, y: number): void {
    const [a, b, c, d] = this.inverse;
    s.setRotation(this.turn).setPosition(a * x + b * y, c * x + d * y);
  }

  private copy(s: Phaser.GameObjects.Image, from: Caster): void {
    s.setTexture(from.texture.key, from.frame.name).setOrigin(from.originX, from.originY).setFlipX(from.flipX);
  }

  /** Something that never moves: its shadow is laid once per change of hour. */
  plant(image: Caster, x: number, y: number): void {
    const shade = this.shade();
    this.copy(shade, image);
    shade.setScale(image.scaleX, image.scaleY);
    this.lay(shade, x, y);
    this.planted.set(image, { shade, x, y });
    this.dirty = true;
  }

  uproot(image: Caster): void {
    this.planted.get(image)?.shade.destroy();
    this.planted.delete(image);
    this.dirty = true;
  }

  /** Lay this frame's shadows under this frame's bodies. */
  update(casters: Iterable<Cast>, now: number): void {
    if (!this.buffer || !this.quad.visible || now - this.drawnAt < EVERY_MS) return;
    let n = 0;
    let signature = "";
    const list = [...casters];
    for (const c of list) signature += `${Math.round(c.x)},${Math.round(c.y)},${c.image.frame.name}${c.image.flipX ? "f" : ""};`;
    if (!this.dirty && signature === this.last) return;
    this.last = signature;
    this.dirty = false;
    this.drawnAt = now;
    for (const c of list) {
      const s = this.pool[n] ?? (this.pool[n] = this.shade());
      this.copy(s, c.image);
      this.lay(s, Math.round(c.x), Math.round(c.y));
      s.setVisible(true);
      n++;
    }
    for (let i = n; i < this.pool.length; i++) this.pool[i].setVisible(false);
    this.buffer.clear();
    this.buffer.beginDraw();
    this.buffer.batchDraw(this.layer, PAD, PAD);
    if (this.walls) this.buffer.batchDraw(this.walls, PAD, PAD);
    // The copy out uses whichever blend mode came last (see LightMap).
    (this.scene.game.renderer as Phaser.Renderer.WebGL.WebGLRenderer).setBlendMode(Phaser.BlendModes.NORMAL);
    this.buffer.endDraw();
  }

  destroy(): void {
    (this.scene.game?.renderer as Phaser.Renderer.WebGL.WebGLRenderer | undefined)?.off?.(Phaser.Renderer.Events.RESTORE_WEBGL, this.onRestore);
    this.layer.destroy();
    this.walls?.destroy();
    this.quad.destroy();
    this.pool.length = 0;
    this.planted.clear();
    if (this.scene.textures?.exists(this.key)) this.scene.textures.remove(this.key);
  }
}
