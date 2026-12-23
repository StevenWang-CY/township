/**
 * SceneAmbience — the town breathing.
 *
 * The map generator emits an "anchors" layer of points; each anchor's `kind`
 * names something living at that spot:
 *
 *   tree       → a tree that leans with the wind as it crosses town
 *   lamp       → a street lamp, lit at dusk, with a moth or two in spring
 *   flower     → a flower patch, and now and then a petal lifting off it
 *   smoke      → chimney smoke; `mode=hearth` only at dawn and dusk
 *   water-foam → ripples, and a mallard minding its own business
 *   prop       → a bench, a stall, a parked car: whatever stands on the map
 *                (coaches are handed to Railroad, which runs them)
 *   windpump   → the wheel turning on its tower
 *   yardsign / noticeboard / pollplace / pollrope / banner / bunting / brazier
 *              → the election's furniture (owned by CivicLayer)
 *
 * What drifts through the air belongs to the season, never to a town: petals
 * in spring, seeds in summer, leaves in autumn, nothing in winter but the
 * weather. Anchor x/y is the foot of the thing, so everything y-sorts with
 * the people walking past it.
 */
import Phaser from "phaser";
import type { PartOfDay } from "./WorldClock";
import type { Season } from "./seasonPalette";
import type { Coach } from "./town/Railroad";
import type { TownLight } from "./town/TownLight";
import { propTexture } from "./town/propArt";
import { fnv1a, mulberry32 } from "../lib/hash";
import { reducedMotion } from "../lib/motion";
import { TILE, TileArt } from "./town/tileArt";
import stampDefs from "./stampDefs.json";
import {
  ensureBirdTextures,
  ensureDuckTextures,
  ensureLeafTextures,
  ensurePetalTexture,
  ensureRippleTextures,
  ensureSmokePuffTextures,
} from "./pixelTextures";
import { canvasTexture } from "./canvasTexture";

// ── Anchor model (parsed from the map's "anchors" object layer) ────────

export interface MapAnchor {
  kind: string;
  x: number;
  y: number;
  /** Registry stamp name for trees (e.g. "tree_light", "tree_fruit_a"). */
  stamp?: string;
  /** Landmark name the anchor belongs to (labels, civic furniture). */
  name?: string;
  /** Every other string property the generator attached. */
  props?: Record<string, string>;
}

// ── Tile stamps (generated: scripts/mapgen/export_window_gids.py) ───────

/** What a lamp changes when it is lit: headlamps, a bus's windows. */
const LIT = new Map((stampDefs.lit as Array<[string, string]>).map(([from, to]) => [parseInt(from.slice(1), 16), parseInt(to.slice(1), 16)]));

function paintTiles(scene: Phaser.Scene, key: string, gids: number[][], lit = false): string | null {
  if (scene.textures.exists(key)) return key;
  const canvas = canvasTexture(scene, key, gids[0].length * TILE, gids.length * TILE);
  if (!canvas) return null;
  const art = TileArt.of(scene);
  art.prepare(gids.flat());
  gids.forEach((row, r) => row.forEach((gid, c) => { if (gid) art.blit(canvas.context, gid, c * TILE, r * TILE); }));
  if (lit) {
    const image = canvas.context.getImageData(0, 0, canvas.width, canvas.height);
    const { data } = image;
    for (let i = 0; i < data.length; i += 4) {
      const to = data[i + 3] ? LIT.get((data[i] << 16) | (data[i + 1] << 8) | data[i + 2]) : undefined;
      if (to !== undefined) { data[i] = to >> 16; data[i + 1] = (to >> 8) & 255; data[i + 2] = to & 255; }
    }
    canvas.context.putImageData(image, 0, 0);
  }
  canvas.refresh();
  return key;
}

/** Texture for a named multi-tile stamp, in the season's colours. */
export function ensureStampTexture(scene: Phaser.Scene, name: string, lit = false): string | null {
  const def = (stampDefs.stamps as Record<string, { gids: number[][] }>)[name];
  return def ? paintTiles(scene, `stamp-${name}-${TileArt.of(scene).season}${lit ? "-lit" : ""}`, def.gids, lit) : null;
}

/** Only what lights up in a stamp when its lamps are on, to lay over it. */
export function ensureLampTexture(scene: Phaser.Scene, name: string): string | null {
  const [dark, lit] = [ensureStampTexture(scene, name), ensureStampTexture(scene, name, true)];
  const key = `${lit}-only`;
  if (!dark || !lit || scene.textures.exists(key)) return dark && lit ? key : null;
  const [from, to] = [dark, lit].map((k) => (scene.textures.get(k) as Phaser.Textures.CanvasTexture).context);
  const { width, height } = to.canvas;
  const canvas = canvasTexture(scene, key, width, height);
  if (!canvas) return null;
  const [was, image] = [from, to].map((c) => c.getImageData(0, 0, width, height));
  for (let i = 0; i < was.data.length; i += 4) {
    if ([0, 1, 2].every((c) => was.data[i + c] === image.data[i + c])) image.data[i + 3] = 0;
  }
  canvas.context.putImageData(image, 0, 0);
  canvas.refresh();
  return key;
}

/** Texture for a single prop tile by name. */
export function ensureSingleTexture(scene: Phaser.Scene, name: string): string | null {
  const gid = (stampDefs.singles as Record<string, number>)[name];
  return gid ? paintTiles(scene, `tile-${name}-${TileArt.of(scene).season}`, [[gid]]) : null;
}

// ── Depth scheme ───────────────────────────────────────────────────────
// ground 0-2, walls 3, wall fittings 4, shadows 98, light 99, people and
// props 100 + y, roofs 5000, drifting air 5400, birds 5450, smoke 5600,
// the page 6100.

/** Depth for a prop standing at `anchorY`: whoever is further south is in
 *  front, people and lamp posts alike. */
export function propDepth(anchorY: number): number {
  return 100 + anchorY;
}

// ── Wind ───────────────────────────────────────────────────────────────

/** Tallest lean of a crown, in texels. */
const LEAN = 1.7;

/**
 * Three frames of a tree: leaning west, still, leaning east. Rows shift by
 * whole texels, more toward the crown, so the trunk stays where it grew.
 */
function ensureSwayFrames(scene: Phaser.Scene, key: string): string {
  const sway = `${key}-sway`;
  if (scene.textures.exists(sway)) return sway;
  const src = scene.textures.get(key).getSourceImage() as HTMLCanvasElement;
  const pad = 2;
  const w = src.width + pad * 2;
  const canvas = canvasTexture(scene, sway, w * 3, src.height);
  if (!canvas) return key;
  for (const lean of [-1, 0, 1]) {
    const x0 = (lean + 1) * w + pad;
    for (let y = 0; y < src.height; y++) {
      const k = 1 - y / src.height;
      canvas.context.drawImage(src, 0, y, src.width, 1, x0 + Math.round(lean * k * k * LEAN), y, src.width, 1);
    }
    canvas.add(lean + 1, 0, (lean + 1) * w, 0, w, src.height);
  }
  canvas.refresh();
  return sway;
}

// ── Public API ─────────────────────────────────────────────────────────

export interface AmbienceOptions {
  season: Season;
  light: TownLight;
  /** Town population: how busy the sky is. */
  population?: number;
}

export interface AmbienceHandle {
  /** Day-part gating: hearth smoke at dawn and dusk, birds by day only. */
  setPartOfDay(part: PartOfDay): void;
  /** How far the street lamps have come up, 0..1. */
  setLamps(level: number): void;
  /** The map's own train, if a line ends here: `Railroad` runs it. */
  coaches: Coach[];
  update(now: number): void;
  destroy(): void;
}

const HEARTH_PARTS: ReadonlySet<PartOfDay> = new Set<PartOfDay>(["dawn", "morning", "evening", "dusk", "night"]);
const BIRD_PARTS: ReadonlySet<PartOfDay> = new Set<PartOfDay>(["dawn", "morning", "midday", "afternoon", "evening"]);
/** What the wind carries: tints, and how many at once. */
const DRIFT: Record<Season, { tints: number[]; count: number; fall: number } | null> = {
  spring: { tints: [0xf3d3d2, 0xf6e6dc, 0xe9b9bd], count: 14, fall: 150 },
  summer: { tints: [0xf4eccb], count: 7, fall: 40 },
  autumn: null,
  winter: null,
};
const LEAVES = [0xb9683a, 0xcf8a45, 0xa24a35, 0xd8ab5a];

export function composeTownAmbience(
  scene: Phaser.Scene,
  townId: string,
  anchors: MapAnchor[],
  W: number,
  H: number,
  opts: AmbienceOptions,
): AmbienceHandle {
  const { light, season } = opts;
  const rng = mulberry32(fnv1a(`ambience|${townId}`));
  const still = reducedMotion();
  // What there is and what is going on, for as long as it is: a town can stay
  // open for hours.
  const objects = new Set<Phaser.GameObjects.GameObject>();
  const tweens = new Set<Phaser.Tweens.Tween>();
  const timers = new Set<Phaser.Time.TimerEvent>();
  const trees: Array<{ image: Phaser.GameObjects.Image; x: number; y: number; seed: number; lean: number }> = [];
  const lamps: Phaser.GameObjects.Image[] = [];
  const airborne: Array<{ image: Phaser.GameObjects.Image; color: number }> = [];
  const moths: Array<{ speck: Phaser.GameObjects.Image; x: number; y: number; seed: number }> = [];
  const coaches: Coach[] = [];
  let part: PartOfDay = "morning";
  let lampLevel = -1;

  const later = (ms: number, then: () => void) => {
    const timer = scene.time.delayedCall(ms, () => { timers.delete(timer); then(); });
    timers.add(timer);
  };
  const glide = (config: Phaser.Types.Tweens.TweenBuilderConfig, then: () => void) => {
    const tween = scene.tweens.add({ ...config, onComplete: () => { tweens.delete(tween); then(); } });
    tweens.add(tween);
  };

  /** Slow upward drift for a tiny pixel (puff, petal). */
  const drift = (
    target: Phaser.GameObjects.GameObject,
    to: { x?: number; y?: number; alpha?: number; scale?: number },
    duration: number,
  ) => scene.tweens.add({ targets: target, ...to, duration, ease: "Linear", onComplete: () => target.destroy() });

  for (const a of anchors) {
    switch (a.kind) {
      case "tree": {
        const key = ensureStampTexture(scene, a.stamp && (stampDefs.stamps as Record<string, unknown>)[a.stamp] ? a.stamp : "tree_light");
        if (!key) break;
        const image = scene.add.image(a.x, a.y, ensureSwayFrames(scene, key), 1).setOrigin(0.5, 1).setDepth(propDepth(a.y));
        light.stand(image, a.x, a.y);
        objects.add(image);
        trees.push({ image, x: a.x, y: a.y, seed: rng() * 1.4, lean: 0 });
        break;
      }

      case "prop": {
        // Already printed on the map; TownMap leaves its tiles out of the ground.
        const key = ensureStampTexture(scene, a.stamp ?? "");
        if (!key) break;
        const thing = scene.add.image(a.x, a.y, key).setOrigin(0.5, 1).setFlipX(a.props?.mirror === "1").setDepth(propDepth(Number(a.props?.foot ?? a.y)));
        objects.add(thing);
        if (a.stamp?.startsWith("coach")) coaches.push({ image: thing, stamp: a.stamp, x: a.x, y: a.y });
        else light.stand(thing, a.x, a.y);
        break;
      }

      case "lamp": {
        const post = scene.add.image(a.x, a.y, propTexture(scene, "lamp")).setOrigin(0.5, 1).setDepth(propDepth(a.y));
        light.stand(post, a.x, a.y);
        light.addLamp(a.x, a.y);
        objects.add(post);
        lamps.push(post);
        if (!still && season !== "winter" && rng() < 0.5) {
          for (let i = 0; i < 2; i++) {
            const speck = scene.add.image(a.x, a.y - 37, "__WHITE").setDisplaySize(1, 1).setTint(0xfff3cf).setDepth(propDepth(a.y) + 0.6).setVisible(false);
            objects.add(speck);
            moths.push({ speck, x: a.x, y: a.y - 37, seed: rng() * 40 });
          }
        }
        break;
      }

      case "glow":
        // A string of lights over a terrace: no post of its own.
        light.addLamp(a.x, a.y);
        break;

      case "flower": {
        const key = season === "winter" ? null : ensureStampTexture(scene, "flower_patch");
        if (!key) break;
        // Ground cover: always under the residents' feet.
        objects.add(scene.add.image(a.x, a.y, key).setOrigin(0.5, 1).setDepth(96));
        if (still) break;
        const petalKey = ensurePetalTexture(scene);
        timers.add(scene.time.addEvent({
          delay: 6200 + rng() * 6800,
          loop: true,
          callback: () => {
            const petal = scene.add.image(a.x + (rng() - 0.5) * 18, a.y - 6, petalKey).setTint(light.airTint(0xfff4f0)).setAlpha(0.9).setDepth(propDepth(a.y) + 1);
            drift(petal, { y: petal.y - 26 - rng() * 14, x: petal.x + 10 + rng() * 24, alpha: 0 }, 3000 + rng() * 1200);
          },
        }));
        break;
      }

      case "smoke": {
        if (still) break;
        // Hearths only smoke when a home would be warm, so a noon reads quiet.
        const hearth = a.props?.mode === "hearth";
        const puffs = ensureSmokePuffTextures(scene);
        timers.add(scene.time.addEvent({
          delay: 1300 + rng() * 800,
          loop: true,
          callback: () => {
            if (hearth && !HEARTH_PARTS.has(part)) return;
            const x = a.x + (rng() - 0.5) * 3;
            const puff = scene.add.image(x, a.y, puffs[0]).setDepth(5600).setAlpha(0.9).setTint(light.airTint());
            const dx = 5 + rng() * 15;
            const rise = 44 + rng() * 16;
            scene.tweens.addCounter({
              from: 0, to: 1, duration: 3200 + rng() * 900, ease: "Linear",
              onUpdate: (tw) => {
                const t = tw.getValue() ?? 0;
                puff.setPosition(x + dx * t * t, a.y - rise * t);
                puff.setTexture(t < 0.34 ? puffs[0] : t < 0.67 ? puffs[1] : puffs[2]).setAlpha(0.85 * (1 - t * t));
              },
              onComplete: () => puff.destroy(),
            });
          },
        }));
        break;
      }

      case "water-foam": {
        if (still) break;
        const rings = ensureRippleTextures(scene);
        timers.add(scene.time.addEvent({
          delay: 2400 + rng() * 1600,
          loop: true,
          callback: () => {
            const ring = scene.add.image(a.x + (rng() - 0.5) * 40, a.y + (rng() - 0.5) * 24, rings[0]).setDepth(12).setAlpha(0.7);
            scene.tweens.addCounter({
              from: 0, to: 1, duration: 1500, ease: "Linear",
              onUpdate: (tw) => {
                const t = tw.getValue() ?? 0;
                ring.setTexture(t < 0.34 ? rings[0] : t < 0.67 ? rings[1] : rings[2]).setAlpha(0.7 * (1 - t));
              },
              onComplete: () => ring.destroy(),
            });
          },
        }));
        break;
      }

      case "windpump": {
        // Its tower is a prop like any other; this is the wheel, turning.
        const turns = ["a", "b", "c"].map((step) => ensureStampTexture(scene, `windpump_wheel_${step}`)).filter((key) => key !== null);
        if (still || turns.length < 3) break;
        const wheel = scene.add.image(a.x, a.y, turns[0]).setOrigin(0.5, 1).setDepth(propDepth(Number(a.props?.foot ?? a.y)) + 0.1);
        let step = 0;
        timers.add(scene.time.addEvent({ delay: 130, loop: true, callback: () => wheel.setTexture(turns[++step % 3]) }));
        light.stand(wheel, a.x, a.y, false);
        objects.add(wheel);
        break;
      }

      default:
        break;
    }
  }

  // ── A mallard on the first stretch of water ────────────────────────
  const water = anchors.find((a) => a.kind === "water-foam");
  if (water && !still) {
    const [duckA, duckB] = ensureDuckTextures(scene);
    const duck = scene.add.image(water.x - 18, water.y - 4, duckA).setDepth(13);
    light.stand(duck, water.x, water.y, false);
    objects.add(duck);
    const paddle = () => {
      if (!duck.active) return;
      const tx = water.x + (rng() - 0.5) * 56;
      const ty = water.y + (rng() - 0.5) * 20;
      duck.setFlipX(tx < duck.x);
      glide({ targets: duck, x: tx, y: ty, duration: 2600 + rng() * 2400, ease: "Sine.easeInOut" }, () => {
        if (!duck.active) return;
        // Dip for a beat, then paddle on.
        duck.setTexture(duckB);
        later(700 + rng() * 900, () => {
          if (!duck.active) return;
          duck.setTexture(duckA);
          later(400 + rng() * 1800, paddle);
        });
      });
    };
    later(800, paddle);
  }

  // ── Birds by day, more of them at first light ───────────────────────
  if (!still) {
    const [wingsUp, wingsDown] = ensureBirdTextures(scene);
    const flock = () => {
      if (BIRD_PARTS.has(part)) {
        const fromLeft = rng() < 0.5;
        const y = 40 + rng() * (H / 2.6);
        const n = part === "dawn" || part === "evening" ? 3 + Math.floor(rng() * 3) : 1 + Math.floor(rng() * 2);
        const duration = 9000 + rng() * 5000;
        for (let i = 0; i < n; i++) {
          const bird = scene.add.image(fromLeft ? -12 : W + 12, y, wingsUp).setDepth(5450).setAlpha(0.85).setFlipX(!fromLeft).setTint(light.airTint());
          objects.add(bird);
          const flap = scene.time.addEvent({
            delay: 200 + rng() * 120, loop: true,
            callback: () => bird.setTexture(bird.texture.key === wingsUp ? wingsDown : wingsUp),
          });
          timers.add(flap);
          const lag = i * 17 * (fromLeft ? -1 : 1);
          bird.x += lag;
          bird.y += (i % 2 === 0 ? 1 : -1) * Math.ceil(i / 2) * 9;
          glide({ targets: bird, x: (fromLeft ? W + 12 : -12) + lag, y: bird.y + (rng() - 0.5) * 40, duration, ease: "Linear" }, () => {
            flap.remove(false);
            timers.delete(flap);
            objects.delete(bird);
            bird.destroy();
          });
        }
      }
      later(9000 + rng() * 15_000, flock);
    };
    later(1500 + rng() * 5000, flock);
  }

  // ── What the season puts in the air ─────────────────────────────────
  const air = DRIFT[season];
  if (!still && air) {
    const petalKey = ensurePetalTexture(scene);
    for (let i = 0; i < air.count; i++) {
      const petal = scene.add.image(rng() * W, rng() * H, petalKey).setAlpha(0.55 + rng() * 0.3).setDepth(5400);
      airborne.push({ image: petal, color: air.tints[i % air.tints.length] });
      objects.add(petal);
      tweens.add(scene.tweens.add({
        targets: petal, x: petal.x + 90 + rng() * 120, y: petal.y + air.fall, duration: 13_000 + rng() * 9000,
        ease: "Linear", repeat: -1, delay: rng() * 5000,
        onRepeat: () => { petal.x = rng() * W - 60; petal.y = rng() * H - 60; },
      }));
    }
  }
  if (!still && season === "autumn") {
    const frames = LEAVES.map((c) => ensureLeafTextures(scene, c));
    timers.add(scene.time.addEvent({
      delay: 1100,
      loop: true,
      callback: () => {
        const tree = trees[Math.floor(rng() * trees.length)];
        if (!tree) return;
        const [flat, tilted] = frames[Math.floor(rng() * frames.length)];
        const x = tree.x + (rng() - 0.5) * 40;
        const y = tree.y - tree.image.height * (0.4 + rng() * 0.4);
        const leaf = scene.add.image(x, y, flat).setDepth(propDepth(tree.y) + 1).setAlpha(0.95).setTint(light.airTint());
        const drop = tree.y + (rng() - 0.3) * 26;
        const ms = 3600 + rng() * 2600;
        scene.tweens.addCounter({
          from: 0, to: 1, duration: ms, ease: "Linear",
          onUpdate: (tw) => {
            const t = tw.getValue() ?? 0;
            const sway = Math.sin(t * 9 + x);
            leaf.setPosition(x + t * 44 + sway * 7, y + (drop - y) * t).setTexture(sway > 0 ? flat : tilted);
          },
          onComplete: () => { drift(leaf, { alpha: 0 }, 5200); },
        });
      },
    }));
  }

  // ── Handle ───────────────────────────────────────────────────────────
  return {
    coaches,
    setPartOfDay(next) { part = next; },
    setLamps(level) {
      for (const f of airborne) f.image.setTint(light.airTint(f.color));
      if (level === lampLevel) return;
      const was = lampLevel > 0.3;
      lampLevel = level;
      const lit = level > 0.3;
      if (lit !== was || lamps[0]?.texture.key === "__MISSING") for (const l of lamps) l.setTexture(propTexture(scene, "lamp", lit));
      for (const m of moths) m.speck.setVisible(lit);
    },
    update(now) {
      if (still) return;
      const t = now / 1000;
      for (const tree of trees) {
        // A gust is a wave: it reaches the east side of town after the west.
        const wave = Math.sin(t * 0.9 - tree.x * 0.011 - tree.y * 0.004 + tree.seed) + 0.45 * Math.sin(t * 2.3 - tree.x * 0.02 + tree.seed * 3);
        const lean = wave > 0.78 ? 1 : wave < -0.95 ? -1 : 0;
        if (lean !== tree.lean) { tree.lean = lean; tree.image.setFrame(lean + 1); }
      }
      if (lampLevel > 0.3) {
        for (const m of moths) {
          const a = t * 2.6 + m.seed;
          m.speck.setPosition(m.x + Math.cos(a) * (5 + 3 * Math.sin(a * 0.7)), m.y + Math.sin(a * 1.3) * 6);
        }
      }
    },
    destroy() {
      for (const t of tweens) t.stop();
      for (const ev of timers) ev.remove(false);
      for (const o of objects) o.destroy();
      light.clearLamps();
    },
  };
}
