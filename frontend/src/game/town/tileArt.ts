/**
 * tileArt — the tiles a town actually uses, in the season's colours.
 *
 * The tile sheets hold some twenty thousand tiles; a town uses about five
 * hundred. This keeps a small working sheet: a tile is copied the first time
 * it is asked for and repainted through the exact colour table that the map
 * previews use. Everything drawn from tiles (the ground, the roofs, trees,
 * signs, cars) is blitted from here, and the great sheets never reach the
 * graphics card.
 */
import Phaser from "phaser";
import stampDefs from "../stampDefs.json";
import { lutFor, remapPixels, type Season } from "../seasonPalette";

export const TILE: number = stampDefs.tileSize;
const SHEETS = stampDefs.sheets as Record<string, { firstgid: number; columns: number }>;
/** The sheets with nothing on them but ground. A town whose ground comes ready
 *  painted never needs them. */
export const GROUND_SHEETS: readonly string[] = ["rpg-tileset", "township-ground"];
/** What stands on it: buildings, trees, benches, cars. */
export const TOWN_SHEETS: readonly string[] = Object.keys(SHEETS).filter((name) => !GROUND_SHEETS.includes(name));
const ORDER = Object.entries(SHEETS).sort((a, b) => b[1].firstgid - a[1].firstgid);
const COLUMNS = 64;
/** Tiled stores mirrored tiles as flags in the top bits of the id. */
const FLIP_X = 0x80000000;
const FLIP_Y = 0x40000000;
export const bareGid = (gid: number): number => gid & 0x1fffffff;
export const mirrored = (gid: number): boolean => (gid & FLIP_X) !== 0;

interface Sheet { image: CanvasImageSource; firstgid: number; columns: number }

export class TileArt {
  season: Season = "summer";
  private canvas = document.createElement("canvas");
  private ctx!: CanvasRenderingContext2D;
  private readonly slots = new Map<number, number>();
  private readonly masks = new Map<number, Uint16Array>();
  private readonly raw: Record<string, CanvasImageSource> = {};

  private constructor() { this.reset(256); }

  /** The working sheet for this game, built from whatever sheets loaded. */
  static of(scene: Phaser.Scene): TileArt {
    const { registry } = scene.game;
    const art = (registry.get("tile-art") as TileArt | undefined) ?? new TileArt();
    for (const name of Object.keys(SHEETS)) {
      if (art.raw[name] || !scene.textures.exists(name)) continue;
      art.raw[name] = scene.textures.get(name).getSourceImage() as HTMLImageElement;
      // Kept in memory to blit from, dropped from the graphics card.
      scene.textures.remove(name);
    }
    if (Object.keys(art.raw).length > 0) registry.set("tile-art", art);
    return art;
  }

  /** Which of these sheets nobody has fetched yet. */
  static missing(scene: Phaser.Scene, names: readonly string[]): string[] {
    const art = scene.game.registry.get("tile-art") as TileArt | undefined;
    return names.filter((name) => !art?.raw[name] && !scene.textures.exists(name));
  }

  private reset(rows: number): void {
    this.canvas = document.createElement("canvas");
    this.canvas.width = COLUMNS * TILE;
    this.canvas.height = rows;
    this.ctx = this.canvas.getContext("2d", { willReadFrequently: true }) as CanvasRenderingContext2D;
    this.ctx.imageSmoothingEnabled = false;
    this.slots.clear();
  }

  /** Repaint for another season. Everything already blitted is stale. */
  setSeason(season: Season): boolean {
    if (season === this.season) return false;
    this.season = season;
    this.reset(256);
    return true;
  }

  /** Copy and repaint any of these tiles not on the working sheet yet. */
  prepare(gids: Iterable<number>): void {
    const fresh: number[] = [];
    for (const g of gids) {
      const gid = bareGid(g);
      if (gid > 0 && !this.slots.has(gid) && this.sheetOf(gid)) {
        this.slots.set(gid, this.slots.size);
        fresh.push(gid);
      }
    }
    if (fresh.length === 0) return;
    const rows = Math.ceil(this.slots.size / COLUMNS) * TILE;
    if (rows > this.canvas.height) {
      const old = this.canvas;
      const kept = new Map(this.slots);
      this.reset(Math.max(rows, old.height * 2));
      for (const [g, i] of kept) this.slots.set(g, i);
      this.ctx.drawImage(old, 0, 0);
    }
    const first = this.slots.get(fresh[0]) as number;
    for (const gid of fresh) {
      const { image, firstgid, columns } = this.sheetOf(gid) as Sheet;
      const local = gid - firstgid;
      const { x, y } = this.at(this.slots.get(gid) as number);
      this.ctx.drawImage(image, (local % columns) * TILE, Math.floor(local / columns) * TILE, TILE, TILE, x, y, TILE, TILE);
    }
    // Whole rows, from the first new tile down. Rows shared with tiles that
    // are already done are skipped pixel by pixel through `done`.
    const top = Math.floor(first / COLUMNS) * TILE;
    const skip = (first % COLUMNS) * TILE;
    const lut = lutFor(this.season);
    const grade = (x: number, y: number, w: number, h: number) => {
      if (w <= 0 || h <= 0) return;
      const image = this.ctx.getImageData(x, y, w, h);
      remapPixels(new Uint32Array(image.data.buffer), lut);
      this.ctx.putImageData(image, x, y);
    };
    grade(skip, top, this.canvas.width - skip, TILE);
    grade(0, top + TILE, this.canvas.width, rows - top - TILE);
  }

  private sheetOf(gid: number): Sheet | null {
    const [name, sheet] = ORDER.find(([, s]) => gid >= s.firstgid) ?? [];
    const image = name ? this.raw[name] : undefined;
    return sheet && image ? { ...sheet, image } : null;
  }

  private at(slot: number): { x: number; y: number } {
    return { x: (slot % COLUMNS) * TILE, y: Math.floor(slot / COLUMNS) * TILE };
  }

  /** Which texels of a tile are painted: a number to a row, a bit to a texel.
   *  Mirroring is the caller's business. */
  solid(gid: number): Uint16Array {
    const bare = bareGid(gid);
    const known = this.masks.get(bare);
    if (known) return known;
    this.prepare([bare]);
    const rows = new Uint16Array(TILE);
    const slot = this.slots.get(bare);
    if (slot === undefined) return rows;
    const { x, y } = this.at(slot);
    const { data } = this.ctx.getImageData(x, y, TILE, TILE);
    for (let i = 0; i < TILE * TILE; i++) if (data[i * 4 + 3] > 127) rows[Math.floor(i / TILE)] |= 1 << (i % TILE);
    this.masks.set(bare, rows);
    return rows;
  }

  blit(ctx: CanvasRenderingContext2D, gid: number, dx: number, dy: number): void {
    const bare = bareGid(gid);
    if (bare <= 0) return;
    if (!this.slots.has(bare)) this.prepare([bare]);
    const slot = this.slots.get(bare);
    if (slot === undefined) return;
    const { x, y } = this.at(slot);
    if ((gid & (FLIP_X | FLIP_Y)) === 0) {
      ctx.drawImage(this.canvas, x, y, TILE, TILE, dx, dy, TILE, TILE);
      return;
    }
    const fx = (gid & FLIP_X) !== 0;
    const fy = (gid & FLIP_Y) !== 0;
    ctx.save();
    ctx.translate(dx + (fx ? TILE : 0), dy + (fy ? TILE : 0));
    ctx.scale(fx ? -1 : 1, fy ? -1 : 1);
    ctx.drawImage(this.canvas, x, y, TILE, TILE, 0, 0, TILE, TILE);
    ctx.restore();
  }
}
