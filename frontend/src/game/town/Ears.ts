/**
 * Ears — the town, heard from where the picture is taken.
 *
 * Every frame it says what there is to hear: the hour and the weather on
 * screen, the cars going by, people murmuring, each from where they are. The
 * rest happens once: a step, a door, a ballot. Nothing is played for effect;
 * what is heard is what is there.
 */
import type Phaser from "phaser";
import { placesFor, sound, type Scene } from "../../lib/sound";
import type { WeatherKind, Weekday } from "../../types/messages";
import type { AgentSprite } from "../AgentSprite";
import type { Pt } from "../NavGrid";
import type { Season } from "../seasonPalette";
import type { TownMap } from "./TownMap";

/** Further out than this, single footsteps are lost in the street. */
const FOOTSTEPS = 560;

export interface Moment {
  seen: Phaser.Geom.Rectangle;
  hour: number;
  season: Season;
  weather: WeatherKind;
  weekday: Weekday | null;
  cars: ReadonlyArray<{ id: string; sprite: Pt }>;
  /** Trains in and out so far, where they can be seen. */
  trains?: number;
  /** Conversations nobody is being told: a murmur, from where it is. */
  murmurs: ReadonlyArray<{ id: string; mid: Pt }>;
  /** Somebody's words are on screen. */
  speaking: boolean;
}

export class Ears {
  private readonly scene: Scene & { view: { x: number; y: number; width: number; height: number } };

  constructor(town: string, season: Season, private readonly map: TownMap) {
    this.scene = { town, season, hour: 12, weather: "clear", view: { x: 0, y: 0, width: 1200, height: 800 }, places: placesFor(map.landmarks, map.anchors) };
  }

  /** Is anybody listening? Off, this costs the picture nothing. */
  get open(): boolean { return sound.snapshot().on; }

  listen(m: Moment): void {
    const { scene } = this;
    scene.hour = m.hour;
    scene.season = m.season;
    scene.weather = m.weather;
    scene.weekday = m.weekday;
    scene.trains = m.trains;
    scene.view.x = m.seen.x;
    scene.view.y = m.seen.y;
    scene.view.width = m.seen.width;
    scene.view.height = m.seen.height;
    sound.scene(scene);
    for (const c of m.cars) sound.track("car", c.id, c.sprite.x, c.sprite.y);
    for (const t of m.murmurs) sound.track("talk", t.id, t.mid.x, t.mid.y);
    sound.speaking(m.speaking);
  }

  /** A foot comes down. */
  step(who: AgentSprite): void {
    if (this.scene.view.width > FOOTSTEPS) return;
    const kind = this.map.grid.kindAt(who.x, who.y);
    sound.cue("step", { at: who, who: who.agentId, on: kind === "grass" || kind === "rough" ? "grass" : "pavement" });
  }

  /** Words are set down on the picture. */
  card(at: Pt): void { sound.cue("card", { at }); }
  door(at: Pt): void { sound.cue("door", { at }); }
  chair(at: Pt): void { sound.cue("chair", { at }); }
  ballot(at: Pt): void { sound.cue("ballot", { at }); }
  mind(at: Pt): void { sound.cue("mind", { at }); }
  news(): void { sound.cue("news"); }
  day(): void { sound.cue("day"); }
}
