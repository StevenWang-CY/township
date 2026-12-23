/**
 * TownLight — the hour, as everything in town feels it.
 *
 * Ground and walls take their light from the LightMap. Everything that
 * stands up (people, trees, signs) takes a tint for the spot it stands on, so
 * a face stays readable at midnight and a roof never catches a street lamp.
 * Windows come on one by one through dusk; a house with someone home glows a
 * shade toward what they think, and only after dark, like a secret.
 */
import Phaser from "phaser";
import type { WeatherKind } from "../../types/messages";
import { fnv1a } from "../../lib/hash";
import type { Rect } from "../NavGrid";
import { LightMap, glowTexture, type Light } from "./LightMap";
import { SunShadows } from "./SunShadows";
import { TILE, TileArt } from "./tileArt";
import type { Window } from "./TownMap";
import { daylightAt, onPeople, paperTint, sunCast, type Daylight, type Rgb } from "./daylight";
import { canvasTexture } from "../canvasTexture";

/** Above the ground, walls and shadows; below everyone. */
export const LIGHT_DEPTH = 99;
const MOON = 0xa9bbe6;
/** Lantern glass above the foot of the post. */
export const LANTERN_H = 37;

type Tintable = Phaser.GameObjects.Image | Phaser.GameObjects.Sprite;
export interface BodyLight { tint: number; rim: { color: number; alpha: number; side: -1 | 1 } | null }

interface Lit { object: Tintable; x: number; y: number; /** Its own paint, before the light. */ paint?: Rgb }
interface House { landmark?: string; at: number; spill: Light; glass: Phaser.GameObjects.Image }

/** Glass with a lamp behind it, dark to bright. */
const LIT: ReadonlyArray<readonly [number, number, number]> = [[222, 152, 84], [246, 198, 126], [254, 238, 196]];

/**
 * The window's own glass, lit from inside. Only the glass is painted, so the
 * sash and the glazing bars stay dark against it, as they do.
 */
function litGlass(scene: Phaser.Scene, w: Window): string {
  const key = `glass-${w.art}-${TileArt.of(scene).season}`;
  if (scene.textures.exists(key)) return key;
  const canvas = canvasTexture(scene, key, w.w, w.h);
  if (!canvas) return "__MISSING";
  const ctx = canvas.context;
  w.tiles.forEach((row, r) => row.forEach((gid, c) => TileArt.of(scene).blit(ctx, gid, c * TILE, r * TILE)));
  const image = ctx.getImageData(0, 0, w.w, w.h);
  const { data } = image;
  const inPane = (x: number, y: number) => w.panes.some((p) => x >= p.x && x < p.x + p.w && y >= p.y && y < p.y + p.h);
  for (let y = 0, i = 0; y < w.h; y++) {
    for (let x = 0; x < w.w; x++, i += 4) {
      const [r, g, b] = [data[i], data[i + 1], data[i + 2]];
      const light = (r * 0.3 + g * 0.59 + b * 0.11) / 255;
      // Glass is the cool part of the pane, plus the white streak on it.
      const glass = inPane(x, y) && light > 0.24 && (b >= r - 2 || light > 0.86);
      if (!glass) { data[i + 3] = 0; continue; }
      const [lr, lg, lb] = LIT[light < 0.45 ? 0 : light < 0.72 ? 1 : 2];
      data[i] = lr;
      data[i + 1] = lg;
      data[i + 2] = lb;
      data[i + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);
  canvas.refresh();
  return key;
}

const toTint = (c: Rgb) => Phaser.Display.Color.GetColor(
  Math.round(Math.min(1, c[0]) * 255), Math.round(Math.min(1, c[1]) * 255), Math.round(Math.min(1, c[2]) * 255),
);

export class TownLight {
  readonly map: LightMap;
  readonly shadows: SunShadows;
  now: Daylight = daylightAt(12);
  private people: Rgb = [1, 1, 1];
  private readonly lit: Lit[] = [];
  private readonly heads: Array<{ glow: Phaser.GameObjects.Image; light: Light }> = [];
  private houses: House[] = [];
  private occupied: ReadonlySet<string> = new Set();
  private leanings: ReadonlyMap<string, string> = new Map();
  private hour = 12;
  private weather: WeatherKind = "clear";
  private roofs?: Tintable;
  private roofTint = -1;
  /** Called with the page colour the hour suggests. */
  onPaper?: (hex: string) => void;

  constructor(private readonly scene: Phaser.Scene, land: Rect) {
    this.map = new LightMap(scene, land, LIGHT_DEPTH);
    this.shadows = new SunShadows(scene, LIGHT_DEPTH - 1);
  }

  /** Glass and the light it throws, from the map's own windows. */
  setWindows(windows: Window[]): void {
    for (const h of this.houses) {
      this.map.remove(h.spill);
      h.glass.destroy();
    }
    this.houses = windows.map((w, i) => {
      const seed = (fnv1a(`window|${w.landmark ?? ""}|${Math.round(w.x)}|${Math.round(w.y)}`) % 1000) / 1000;
      return {
        landmark: w.landmark,
        // Somebody is always first to switch on, and somebody always last.
        at: 0.12 + seed * 0.62,
        spill: this.map.add({ kind: "window", x: w.x + w.w / 2, y: w.y + w.h * 0.62, rx: 15 + w.w * 0.6, ry: 26, color: 0xffa650, power: 0.62, on: 0, seed: i }),
        glass: this.scene.add.image(w.x, w.y, litGlass(this.scene, w)).setOrigin(0).setDepth(LIGHT_DEPTH + 0.5).setAlpha(0),
      };
    });
    this.refresh();
  }

  /** Roofs share the sky's light and nothing else. */
  setRoofs(roofs: Tintable | undefined): void {
    this.roofs = roofs;
    this.roofTint = -1;
    this.refresh();
  }

  /** A street lamp: a pool at its foot and a bloom at the glass. */
  addLamp(x: number, y: number): void {
    const light = this.map.add({ x, y: y - 3, flicker: 0.05 });
    const glow = this.scene.add.image(x, y - LANTERN_H, glowTexture(this.scene))
      .setTint(0xffd9a0).setBlendMode(Phaser.BlendModes.ADD).setDisplaySize(40, 40).setDepth(100 + y + 0.5).setAlpha(0);
    this.heads.push({ glow, light });
  }

  clearLamps(): void {
    for (const h of this.heads) { h.glow.destroy(); this.map.remove(h.light); }
    this.heads.length = 0;
  }

  /** Something upright that never moves: lit where it stands, and casting. */
  stand(object: Tintable, x: number, y: number, casts = true): void {
    this.lit.push({ object, x, y });
    if (casts) this.shadows.plant(object, x, y);
    object.once(Phaser.GameObjects.Events.DESTROY, () => {
      const i = this.lit.findIndex((l) => l.object === object);
      if (i >= 0) this.lit.splice(i, 1);
      this.shadows.uproot(object);
    });
    object.setTint(this.tintAt(x, y, this.now.ambient, 0.7));
  }

  /** Repaint something that stands here: a yard sign, a banner. */
  paint(object: Tintable, color: number | null): void {
    const l = this.lit.find((x) => x.object === object);
    if (!l) return;
    l.paint = color === null ? undefined : [((color >> 16) & 255) / 255, ((color >> 8) & 255) / 255, (color & 255) / 255];
    this.relight(l);
  }

  private relight(l: Lit): void {
    const { ambient } = this.now;
    const p = l.paint;
    l.object.setTint(this.tintAt(l.x, l.y, ambient, 0.7, p));
  }

  /** The sky's light as a tint, for things that drift through the air. */
  airTint(color = 0xffffff): number {
    const { ambient } = this.now;
    return toTint([ambient[0] * ((color >> 16) & 255) / 255, ambient[1] * ((color >> 8) & 255) / 255, ambient[2] * (color & 255) / 255]);
  }

  setTime(hour: number, weather: WeatherKind = this.weather): void {
    this.hour = hour;
    this.weather = weather;
    this.refresh();
  }

  /** Buildings with someone inside, and how the people there lean. */
  setHomes(occupied: ReadonlySet<string>, leanings: ReadonlyMap<string, string>): void {
    this.occupied = occupied;
    this.leanings = leanings;
    this.refresh();
  }

  private refresh(): void {
    this.now = daylightAt(this.hour, this.weather);
    this.people = onPeople(this.now.ambient);
    this.map.set(this.now.ambient, this.now.lamps);
    this.shadows.aim(sunCast(this.hour), this.now.shadow);
    for (const house of this.houses) this.lightHouse(house);
    for (const { glow } of this.heads) glow.setAlpha(this.now.lamps * 0.62).setVisible(this.now.lamps > 0.02);
    const { ambient } = this.now;
    const top = Math.max(1, ...ambient);
    const roof = toTint(ambient.map((v) => v / top) as unknown as Rgb);
    if (roof !== this.roofTint) {
      this.roofTint = roof;
      this.roofs?.setTint(roof);
    }
    for (const l of this.lit) this.relight(l);
    this.onPaper?.(paperTint(this.now));
  }

  private lightHouse(house: House): void {
    const { lamps } = this.now;
    const home = house.landmark !== undefined && this.occupied.has(house.landmark);
    const lit = Phaser.Math.Clamp((lamps - house.at) / 0.1, 0, 1);
    // Past eleven, only the houses with someone still up stay bright.
    const late = this.hour >= 23 || this.hour < 5;
    const glow = lit * (late && !home ? 0.28 : 1);
    house.spill.on = glow;
    const lean = home && house.landmark ? this.leanings.get(house.landmark) : undefined;
    const color = lean ? blend(0xffffff, Phaser.Display.Color.HexStringToColor(lean).color, 0.2) : 0xffffff;
    house.glass.setTint(color).setAlpha(Math.max(glow * 0.94, home ? 0.1 : 0));
  }

  private tintAt(x: number, y: number, base: Rgb, take: number, paint: Rgb = [1, 1, 1]): number {
    const k = this.map.reach(x, y).glow * take;
    return toTint([
      Math.min(1, base[0] + 0.95 * k) * paint[0], Math.min(1, base[1] + 0.72 * k) * paint[1], Math.min(1, base[2] + 0.42 * k) * paint[2],
    ]);
  }

  /** How the light falls on a person standing at (x, y). */
  onBody(x: number, y: number): BodyLight {
    const { lamps } = this.now;
    if (lamps <= 0) return { tint: toTint(this.people), rim: null };
    const { glow, from } = this.map.reach(x, y);
    const k = glow * 0.55;
    const tint = toTint([this.people[0] + 0.95 * k, this.people[1] + 0.76 * k, this.people[2] + 0.5 * k]);
    // Lamp side in lamp light, and out of its reach a thread of moon, so a
    // silhouette never sinks into the street whatever its colours are.
    const lampRim = glow * 0.9;
    const moonRim = 0.34 * Math.max(0, lamps - 0.35);
    return lampRim > moonRim
      ? { tint, rim: { color: 0xffce84, alpha: Math.min(0.85, lampRim * lamps), side: from } }
      : { tint, rim: moonRim > 0.02 ? { color: MOON, alpha: moonRim, side: -1 } : null };
  }

  update(time: number): void { this.map.update(time); }

  destroy(): void {
    this.clearLamps();
    for (const h of this.houses) h.glass.destroy();
    this.houses = [];
    this.lit.length = 0;
    this.shadows.destroy();
    this.map.destroy();
  }
}

function blend(a: number, b: number, t: number): number {
  const m = (s: number) => Math.round(((a >> s) & 255) * (1 - t) + ((b >> s) & 255) * t);
  return (m(16) << 16) | (m(8) << 8) | m(0);
}
