/**
 * castTextures — painted people as Phaser frames.
 *
 * Nobody downloads a sprite sheet. A resident's standing and walking frames
 * are painted when they join the town and every other pose the first time
 * they strike it, onto pages the whole crowd shares. Two people with the
 * same look share the same paint.
 */
import type Phaser from "phaser";
import { PixelAtlas } from "./atlas";
import { lookKey, type Look } from "./look";
import { FRAME_H, FRAME_W, Grid, paintFrame, writeFrame } from "./painter";
import { paletteFor } from "./palette";
import { poseAt, poseFrames, type PoseName, type View } from "./poses";

const VIEWS: readonly View[] = ["down", "side", "up"];
const grid = new Grid();
const buffers = new Map<number, ImageData>();

/** One person's paint. Ask for a frame and it exists. */
export class Wardrobe {
  private readonly palette: Uint8ClampedArray;
  private readonly runs = new Map<string, Phaser.Textures.Frame[]>();

  constructor(private readonly atlas: PixelAtlas, private readonly id: string, private readonly look: Look) {
    this.palette = paletteFor(look);
    for (const view of VIEWS) for (const pose of ["idle", "walk"] as const) this.run(view, pose);
  }

  frame(view: View, pose: PoseName, index: number): Phaser.Textures.Frame {
    const run = this.run(view, pose);
    return run[index % run.length];
  }

  private run(view: View, pose: PoseName): Phaser.Textures.Frame[] {
    const key = `${view}:${pose}`;
    const known = this.runs.get(key);
    if (known) return known;
    const n = poseFrames(pose);
    const w = n * FRAME_W;
    let image = buffers.get(w);
    if (!image) buffers.set(w, (image = new ImageData(w, FRAME_H)));
    image.data.fill(0);
    for (let i = 0; i < n; i++) {
      paintFrame(grid, this.look, view, poseAt(pose, i, view, this.look.elder));
      writeFrame(grid, this.palette, image.data, w, i * FRAME_W, 0);
    }
    const run = this.atlas.strip(`${this.id}:${key}`, image, n);
    this.runs.set(key, run);
    return run;
  }
}

/** The cast of one game, shared by every scene in it. */
export class CastTextures {
  private readonly people = new Map<string, Wardrobe>();

  private constructor(private readonly atlas: PixelAtlas) {}

  static of(scene: Phaser.Scene): CastTextures {
    const { registry } = scene.game;
    const known = registry.get("cast-textures") as CastTextures | undefined;
    if (known) return known;
    const made = new CastTextures(PixelAtlas.of(scene));
    registry.set("cast-textures", made);
    return made;
  }

  of(look: Look): Wardrobe {
    const key = lookKey(look);
    let made = this.people.get(key);
    if (!made) this.people.set(key, (made = new Wardrobe(this.atlas, `p${this.people.size}`, look)));
    return made;
  }
}
