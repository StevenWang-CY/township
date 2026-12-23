/**
 * TownScene — the living pixel town.
 *
 * This is the conductor. The town itself (ground, doors, paths) is a TownMap;
 * the hour is a TownLight; who is where is Residents; what they say to each
 * other is Staging; what the camera does about it is the Director. The scene
 * wires them together, keeps the clock, and answers the interface.
 *
 * ── Capture hooks ─────────────────────────────────────────────────────
 * `?capture=1` opens a fixed-seed scene that holds its camera still, and
 * every scene exposes `window.__town` (see town/captureApi) with scriptable
 * controls for stills, recordings and the browser tests.
 */
import Phaser from "phaser";
import { DEMO_MODE } from "../demo/demoMode";
import { landmarksFor } from "../hooks/useTownData";
import { appUrl } from "../lib/assetUrl";
import { fnv1a, mulberry32 } from "../lib/hash";
import { stanceChangeKind, type StanceChange, type StanceState } from "../lib/stance";
import type { AgentState, LandmarkData, TownData, TownId, WeatherKind } from "../types/messages";
import type { UserProfile } from "../context/UserProfileContext";
import { AgentSprite, BODY_H, type AgentActivity, type BubbleSentiment, type EmotionalResponse, type GestureKind, type VoteImpact } from "./AgentSprite";
import { pickExchange, relationshipKind, sharedConcernKey } from "./AmbientLines";
import { CivicLayer, type CivicEnv, type CivicResident } from "./CivicLayer";
import type { Pt } from "./NavGrid";
import { WORLD_H, WORLD_W } from "./NavGrid";
import { INTERACTION_RADIUS, PlayerSprite } from "./PlayerSprite";
import { composeTownAmbience, type AmbienceHandle } from "./SceneAmbience";
import { TrafficLayer } from "./TrafficLayer";
import { WorldClock } from "./WorldClock";
import { RENDER_DPR, setFillBudget, townAccent, townMapKey, type QualityTier } from "./config";
import { createCast, type Cast } from "./people/cast";
import { playerLook } from "./people/look";
import { SpeechBoard } from "./people/speech";
import { reducedMotion } from "../lib/motion";
import { seasonForDate, type Season } from "./seasonPalette";
import { CameraRig } from "./town/CameraRig";
import { Crowd } from "./town/Crowd";
import { Ears } from "./town/Ears";
import { Director } from "./town/Director";
import { Governor } from "./town/Governor";
import type { Light } from "./town/LightMap";
import { Motes } from "./town/Motes";
import { PageEdge } from "./town/PageEdge";
import { Passersby } from "./town/Passersby";
import { Railroad } from "./town/Railroad";
import { PollingDay } from "./town/PollingDay";
import { Residents, type Resident } from "./town/Residents";
import { Sayings } from "./town/Sayings";
import type { Hidden, Sight } from "./town/Sight";
import { Staging, type Talk, type TalkKind } from "./town/Staging";
import { Threads, type Thread } from "./town/Threads";
import { TownLight } from "./town/TownLight";
import { TownMap, townPictures, type TiledMap } from "./town/TownMap";
import { Weather } from "./town/Weather";
import { installCaptureApi } from "./town/captureApi";
import { LONGEST_FRAME_MS, advanceStage, stageNow } from "./town/clock";
import { gathering, type Insets } from "./town/cameraMath";
import { EDGE } from "./town/land";
import { cornerFor, scout, type Site } from "./town/scout";
import type { StageView } from "./town/stageView";
import { GROUND_SHEETS, TOWN_SHEETS, TileArt } from "./town/tileArt";

/** Authored art is declared by scenario data, never inferred from a town id. */
export function hasAuthoredTownMap(mapPath?: string | null): boolean {
  return typeof mapPath === "string" && mapPath.startsWith("assets/maps/");
}

export interface TownSceneData {
  scenarioId: string;
  townId: TownId;
  mapPath?: string;
  reducedMotion?: boolean;
  /** Open on the whole town (default when nobody is playing). */
  overview?: boolean;
  /** Town population: how busy the streets and the sky are. */
  population?: number;
  startClock?: { hour: number; minute: number };
  /** The town's own places, when they are already known. */
  town?: TownData | null;
  /** ISO date the world is drawn for, or a season outright. */
  seasonDate?: string;
  season?: Season;
  /** What everybody looks like; shared with the portraits in the page. */
  cast?: Cast;
}

export interface SetWorldTimeOptions {
  day?: number | null;
  date?: string | null;
  /** Re-run routines for the new hour (default true; seeks pass false). */
  applyRoutines?: boolean;
  /** Land at once: no light sweeping across the hours between. */
  silent?: boolean;
}

/** How a recorded conversation should be played, decided by the story. */
export interface TalkCue {
  /** Over in a moment: only for people who are together already. */
  brief?: boolean;
  /** Its words are heard. Otherwise it is a murmur in the background. */
  staged?: boolean;
  /** Whose mind it will change, if anyone's. */
  turned?: string;
  /** Times these people have talked before. */
  before?: number;
  /** Milliseconds until its first line. */
  within?: number;
  /** It began before we got here: everyone is already standing there. */
  underway?: boolean;
}

/** Further than this, going to see somebody turns the page, and shows only
 *  the last few steps of the way. */
const SHORT_WALK = 190;
const LAST_STEPS = 64;

/** The point on a way that is `d` short of its end. */
function pointBefore(way: Pt[], d: number): Pt {
  for (let i = way.length - 1; i > 0; i--) {
    const [a, b] = [way[i - 1], way[i]];
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (len >= d) return { x: b.x + ((a.x - b.x) * d) / len, y: b.y + ((a.y - b.y) * d) / len };
    d -= len;
  }
  return way[0];
}

/** One for the whole visit: what a device can do does not change by town. */
let governor: Governor | null = null;

/** One hour of sky takes this long to pass between beats. */
const SKY_MS_PER_HOUR = 300;
const SKY_MIN_MS = 700;
const SKY_MAX_MS = 3400;
/** Before the first page the town waits in the last of the dark, and the story's
 *  first hour comes up as a morning. */
const FIRST_LIGHT = 5.75;
const SUNRISE_MS = 4200;
/** People nobody is watching may cover ground faster, and somebody the scene
 *  is waiting for is already round the corner when we look. */
const UNSEEN_HASTE = 3;
const EXPECTED_HASTE = 14;

/** The talk on stage, as the page needs to know it. */
export interface TalkHeard { id: string; lines: number; over: boolean }

export class TownScene extends Phaser.Scene {
  /* What tests, captures and the interface may look at. */
  readonly agentSprites = new Map<string, AgentSprite>();
  map!: TownMap;
  rig!: CameraRig;
  director!: Director;
  light!: TownLight;
  staging!: Staging;
  residents!: Residents;
  passersby!: Passersby;
  polls!: PollingDay;
  /** The narrator, where there is no story to do it. */
  readonly sayings = new Sayings((saying) => this.events.emit("saying", saying));
  motes!: Motes;
  civic?: CivicLayer;
  captureMode = false;
  frozen = false;

  private data_!: TownSceneData;
  private cast: Cast = createCast(null);
  private clock = new WorldClock({ startHour: 8, minutesPerSecond: 1 });
  private season: Season = "summer";
  private player: PlayerSprite | null = null;
  private pendingPlayer: UserProfile | null = null;
  /** Who the player is: whose name, face and clothes. */
  private playing = "";
  /** Whom the visitor is talking with, or walking up to. */
  private company: string | null = null;
  private landmarks: LandmarkData[] = [];
  private crowd!: Crowd;
  /** Whoever took the picture could also hear it. A photograph cannot. */
  private ears?: Ears;
  private edge!: PageEdge;
  private board!: SpeechBoard;
  private ambience?: AmbienceHandle;
  private traffic?: TrafficLayer;
  private railroad?: Railroad;
  private lastCivic?: { env: CivicEnv; residents: CivicResident[] };
  weather!: Weather;
  threads!: Threads;
  /** Story speed: everything on stage keeps up with the playhead. */
  private pace = 1;
  /** The camera's own clock: real time, except while the story holds. */
  private shots = 0;
  private movingShadows = true;
  /** A talk is being joined midway: cut to it, do not travel. */
  private jumped = false;
  /** Hour the sky is showing, and where it is heading. */
  private sky = 8;
  /** No hour of the record has come yet: the next is where it starts, not later. */
  private waiting = true;
  private sweep?: { from: number; span: number; t: number; ms: number };
  private sight?: Sight;
  /** Where to set a conversation, by place. */
  private readonly sites = new Map<string, Site[]>();
  private selected: string | null = null;
  private labelPolicy: "quiet" | "all" = "quiet";
  private motionReduced = false;
  private lastMotion = false;
  private occupancyClock = 0;
  private lastEncounterAt = -Infinity;
  private optionColors: Record<string, string> = {};
  private undecidedId = "undecided";
  private readonly headlights = new Map<Phaser.GameObjects.Image, Light>();
  private capture?: () => void;
  private savedRandom?: typeof Math.random;

  constructor() {
    super({ key: "TownScene" });
  }

  init(data: TownSceneData): void {
    this.data_ = data;
    this.season = data.season ?? seasonForDate(data.seasonDate);
    this.cast = data.cast ?? createCast(null);
    this.motionReduced = Boolean(data.reducedMotion);
    this.clock = new WorldClock({
      startHour: data.startClock?.hour ?? 8, startMinute: data.startClock?.minute ?? 0, minutesPerSecond: 1,
    });
    this.landmarks = (data.town?.landmarks?.length ? data.town.landmarks : landmarksFor(data.townId)).slice();
    this.agentSprites.clear();
    this.player = null;
    this.frozen = false;
    this.sweep = undefined;
    this.selected = null;
    this.lastCivic = undefined;
    this.headlights.clear();
    this.sight = undefined;
    this.sites.clear();
    this.pace = 1;
    this.seedForCapture();
    this.sky = this.clock.fractionalHour();
    this.waiting = true;
  }

  /** Stills repeat exactly: one seed per town, and the hour held at dusk. */
  private seedForCapture(): void {
    try {
      this.captureMode = new URLSearchParams(window.location.search).get("capture") === "1";
    } catch {
      this.captureMode = false;
    }
    this.restoreRandom();
    if (!this.captureMode) return;
    this.savedRandom = Math.random;
    Math.random = mulberry32(fnv1a(`capture|${this.data_.townId}`));
    this.clock = new WorldClock({ startHour: 16, startMinute: 30, minutesPerSecond: 1 });
  }

  private restoreRandom(): void {
    if (this.savedRandom) Math.random = this.savedRandom;
    this.savedRandom = undefined;
  }

  preload(): void {
    this.fetchSheets(TOWN_SHEETS);
    if (!this.textures.exists("campfire")) this.load.spritesheet("campfire", appUrl("assets/spritesheets/campfire.png"), { frameWidth: 32, frameHeight: 32 });
    // An unrelated package that reuses a town id must never inherit somebody
    // else's map: only a declared path loads one.
    const { townId, mapPath } = this.data_;
    const map = townMapKey(townId);
    if (!mapPath || !hasAuthoredTownMap(mapPath)) {
      this.cache.json.remove(map);
      return;
    }
    // The ground comes ready painted for the story's own season. For another
    // one, or if the pictures cannot be had, the tiles to paint it come instead.
    const ground = () => {
      const pictures = townPictures(this.cache.json.get(map) as TiledMap | undefined, townId, mapPath, this.season);
      for (const { key, path } of pictures) if (!this.textures.exists(key)) this.load.image(key, appUrl(path));
      if (pictures.length === 0) this.fetchSheets(GROUND_SHEETS);
      else this.load.once(Phaser.Loader.Events.FILE_LOAD_ERROR, () => this.fetchSheets(GROUND_SHEETS));
    };
    if (this.cache.json.exists(map)) ground();
    else {
      this.load.once(`${Phaser.Loader.Events.FILE_KEY_COMPLETE}json-${map}`, ground);
      this.load.json(map, appUrl(mapPath));
    }
  }

  private fetchSheets(names: readonly string[]): void {
    for (const name of TileArt.missing(this, names)) this.load.image(name, appUrl(`assets/tilesets/${name}.png`));
  }

  /* ── Building the town ────────────────────────────────────── */

  create(): void {
    const { townId, population = 0 } = this.data_;
    (window as unknown as { __townshipScene?: TownScene }).__townshipScene = this;
    this.board = SpeechBoard.of(this);
    this.map = new TownMap(this, townId);
    this.map.build(this.landmarks, this.season);
    this.light = new TownLight(this, { x: -EDGE, y: -EDGE, w: WORLD_W + EDGE * 2, h: WORLD_H + EDGE * 2 });
    this.edge = new PageEdge(this);
    this.light.onPaper = (hex) => {
      this.edge.setPaper(hex);
      this.events.emit("paper", hex);
    };
    this.motes = new Motes(this);
    this.weather = new Weather(this);
    this.threads = new Threads(this);
    this.rig = new CameraRig(this);
    this.director = new Director(
      this.rig, (room, from) => gathering(this.outAndAbout(), room, from),
      () => { const seen = this.rig.seen(-12); return !this.outAndAbout().some((p) => seen.contains(p.x, p.y)); },
    );

    this.residents = new Residents({
      scene: this, map: this.map, clock: this.clock, cast: () => this.cast, scenarioTown: townId, replay: DEMO_MODE,
      bodies: this.agentSprites, player: () => this.player,
      stance: (a) => this.stanceFor(a.opinion?.candidate, a.opinion?.confidence),
      busy: (id) => this.staging.inConversation(id) || this.polls.has(id) || this.company === id,
      townColor: townAccent,
      onDoor: (at) => this.openDoor(at),
      onSeat: (at) => this.ears?.chair(at),
      inView: (x, y) => this.rig.seen(24).contains(x, y),
      occupied: (x, y, clearance, except) => this.isOccupied(x, y, clearance, except),
    });
    this.staging = new Staging({
      scene: this,
      body: (id) => { const b = this.agentSprites.get(id); return b === this.player ? undefined : b; },
      meetingPoints: (ids, location, near, kind) => this.meetingPoints(ids, location, near, kind),
      standable: (x, y) => !this.map.isBlocked(x, y, 4) && this.map.grid.isWalkable(x, y) && !this.map.isRoad(x, y),
      occupied: (x, y, clearance, except) => this.isOccupied(x, y, clearance, except),
      claim: (id, agentId, at) => { this.residents.borrow(agentId); this.map.spots.reserveAt(id, agentId, at, "chat"); },
      release: (agentId) => this.map.spots.release(agentId, "chat"),
      goHome: (id) => this.residents.goHome(id),
      bond: (a, b) => this.bond(a, b),
      onGathering: (talk) => this.director.talk(talk),
      onSettled: (talk) => {
        if (talk.kind !== "staged") return;
        this.residents.makeRoom(talk.mid);
        this.director.talk(talk, { cut: this.jumped });
      },
      onVoice: (talk, id, last) => {
        this.tellPage(talk);
        if (last) this.withBody(id, (b) => this.director.lean(b, talk));
      },
      onParted: (talk) => this.afterTalk(talk),
    });
    this.polls = new PollingDay({
      scene: this, map: this.map, civic: () => this.civic,
      residents: () => [...this.residents.people.values()].map((p) => p.body),
      busy: (id) => this.staging.isAwaited(id),
      excuse: (id) => { const talk = this.staging.talkOf(id); if (talk && !this.staging.isAwaited(id)) this.staging.end(talk.id, { farewell: false }); },
      borrow: (id) => this.residents.borrow(id),
      goHome: (id) => this.residents.goHome(id),
      onBallot: (who) => { this.director.close(who); this.director.release(4600); },
      onDrop: (at) => this.ears?.ballot(at),
    });
    this.crowd = new Crowd({
      player: () => this.player, bodies: () => this.allBodies(),
      anchored: (b) => this.isAnchored(b),
      stepAside: (who, from) => this.residents.stepAside(who, from),
      footing: (x, y) => (!this.map.grid.isWalkable(x, y) ? "none" : this.map.grid.kindAt(x, y) === "road" ? "kerb" : "good"),
      talks: () => this.staging.all().filter((t) => t.settled).map((t) => t.mid),
      talking: () => this.staging.all().filter((t) => t.settled).flatMap((t) => [...t.people, ...t.listeners].flatMap((id) => this.agentSprites.get(id) ?? [])),
    });
    this.passersby = new Passersby(this, this.map, townId, population, (x, y, clearance, except) => this.isOccupied(x, y, clearance, except));
    this.ears = this.captureMode ? undefined : new Ears(townId, this.season, this.map);
    this.dress();
    this.light.setWindows(this.map.windows());
    this.light.setRoofs(this.map.roofs);
    this.light.shadows.setWalls(this.map.walls);

    // The scene is used again for the next town, and so are these emitters:
    // whatever listens to them has to let go when this town closes.
    const refit = () => this.rig.refit();
    const followOn = () => { if (!this.player) this.followStory(); };
    const gone = () => this.close();
    this.scale.on("resize", refit);
    this.input.on("pointerup", this.onTap, this);
    this.events.on("camera-idle", followOn);
    if (this.captureMode) {
      this.director.on = false;
      this.rig.hold();
    }
    this.lastMotion = this.motionReduced || reducedMotion();
    this.showHour(this.sky);
    this.syncPartOfDay();
    governor?.excuse();
    if (governor && governor.tier !== "full") this.setQuality(governor.tier);

    this.capture = installCaptureApi(this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.scale.off("resize", refit);
      this.input.off("pointerup", this.onTap, this);
      this.events.off("camera-idle", followOn);
      this.events.off(Phaser.Scenes.Events.DESTROY, gone);
      this.close();
    });
    this.events.once(Phaser.Scenes.Events.DESTROY, gone);

    // Passers-by come once the residents are in, or anyway after a beat.
    this.time.delayedCall(3000, () => this.passersby.start());
    // A live town strikes up its own small talk. A recording never does:
    // nothing may happen that the record does not say.
    if (!DEMO_MODE) this.time.addEvent({ delay: 20_000, loop: true, callback: () => this.maybeEncounter() });
    if (this.pendingPlayer) {
      const p = this.pendingPlayer;
      this.pendingPlayer = null;
      this.addPlayer(p);
    }
  }

  private close(): void {
    this.capture?.();
    this.capture = undefined;
    this.restoreRandom();
    this.staging?.clear();
    this.motes?.clear();
    this.civic?.destroy();
    this.civic = undefined;
    this.traffic?.destroy();
    this.traffic = undefined;
    this.railroad?.destroy();
    this.railroad = undefined;
    this.ambience?.destroy();
    this.ambience = undefined;
    this.weather?.destroy();
    // Its two pictures live on the graphics card until somebody says so.
    this.light?.destroy();
    this.rig?.destroy();
    this.map?.release();
  }

  /** Everything that stands on the map: trees, lamps, the election, cars. */
  private dress(): void {
    const { townId, population = 0 } = this.data_;
    this.railroad?.destroy();
    this.ambience?.destroy();
    this.ambience = composeTownAmbience(this, townId, this.map.anchors, WORLD_W, WORLD_H, {
      season: this.season, light: this.light, population,
    });
    this.railroad = this.ambience.coaches.length === 0 ? undefined : new Railroad(this, this.light, this.ambience.coaches, {
      land: WORLD_W, rng: mulberry32(fnv1a(`train|${townId}`)),
      footing: (at) => this.map.footingAbove(at), keepOff: (ground) => this.map.grid.putDown(ground),
      onIn: (doors, people) => this.passersby.alight(doors, people),
      onCall: (doors) => this.passersby.leaveBy(doors),
    });
    this.civic?.destroy();
    this.civic = new CivicLayer({
      scene: this, light: this.light,
      optionColor: (id) => this.optionColors[id] ?? "#FFFFFF",
      landmarkEntrance: (name) => this.map.door(name),
      nearestWalkable: (pt) => this.map.grid.nearestWalkable(pt.x, pt.y, 96, { avoidRoad: true }) ?? pt,
      putDown: (rect) => this.map.grid.putDown(rect),
    }, this.map.anchors);
    if (this.lastCivic) this.civic.apply(this.lastCivic.env, this.lastCivic.residents, { animate: false });
    this.traffic?.destroy();
    this.traffic = new TrafficLayer(this, this.map.lanes, this.map.stops, this.map.signals(), {
      population, bodies: () => this.allBodies().filter((b) => b.visible && !b.isIndoors()),
    });
    this.syncPartOfDay();
  }

  /* ── Every frame ──────────────────────────────────────────── */

  update(time: number, delta: number): void {
    if (this.frozen) return;
    // Two clocks: the story's, which a pause holds still, and the world's.
    const real = Math.min(LONGEST_FRAME_MS, delta);
    this.govern();
    const ms = real * this.pace;
    const now = advanceStage(this, ms);
    const still = this.motionReduced || reducedMotion();
    if (still !== this.lastMotion) this.setReducedMotion(this.motionReduced);

    if (!DEMO_MODE) this.runClock(ms);
    this.advanceSky(ms);

    this.crowd.update(ms);
    this.staging.update(now);
    const seen = this.rig.seen(40);
    for (const b of this.allBodies()) {
      const unseen = b.isWalking() && b !== this.player && !this.captureMode && !seen.contains(b.x, b.y);
      const awaited = this.polls.awaited(b.agentId) || this.staging.isAwaited(b.agentId);
      const haste = !unseen ? 1 : awaited ? EXPECTED_HASTE : UNSEEN_HASTE;
      b.tick(ms * haste, now);
      if (b.footfall && b.visible && !unseen) this.ears?.step(b);
    }
    this.motes.update(ms, now);
    this.threads.update(this.threads.kept ? real : ms);
    this.sayings.update(ms);
    this.traffic?.update(ms);
    if (!this.captureMode) this.railroad?.update(ms, this.sky);
    this.ambience?.update(time);
    this.board.expire(now);
    if (this.pace > 0) this.shots += real;
    this.director.update(this.shots);
    this.rig.update(real, time);
    this.edge.setVeil(this.rig.veil);
    this.weather.update(real, time, this.light.now.lamps, seen);

    this.shine(time, seen);
    if (this.ears?.open) this.ears.listen({
      seen: this.rig.seen(), hour: this.sky, season: this.season, weather: this.weather.kind, weekday: this.clock.weekday ?? null,
      cars: ms > 0 ? this.traffic?.moving() ?? [] : [], trains: this.railroad?.moves,
      murmurs: ms > 0 ? this.staging.all().filter((t) => t.settled && t.kind !== "staged") : [],
      speaking: this.board.all().some((c) => c.kind === "line"),
    });
    this.occupancyClock += ms;
    if (this.occupancyClock >= 1000) { this.occupancyClock = 0; this.refreshHomes(); }
  }

  /** Ask less of a device that is falling behind. Stills are never judged. */
  private govern(): void {
    if (this.captureMode) return;
    governor ??= new Governor();
    const tier = governor.frame(this.game.loop.rawDelta);
    if (tier) this.setQuality(tier);
  }

  private setQuality(tier: QualityTier): void {
    setFillBudget(tier);
    this.light.map.setScale(tier === "full" ? 0.5 : 0.25);
    this.movingShadows = tier !== "light";
    // The canvas follows its element's size; this has it look again.
    this.game.events.emit("township-remeasure");
  }

  /** Light every body on screen, lay its shadow, and redraw the pools. */
  private shine(time: number, seen: Phaser.Geom.Rectangle): void {
    const cast: Array<{ image: Phaser.GameObjects.Image; x: number; y: number }> = [];
    for (const b of this.allBodies()) {
      if (!b.visible || b.alpha <= 0 || !seen.contains(b.x, b.y)) continue;
      const { tint, rim } = this.light.onBody(b.x, b.y);
      b.setLight(tint, rim);
      if (this.movingShadows && b.alpha > 0.5) cast.push(...b.silhouettes());
    }
    const dark = this.light.now.lamps;
    const cars = this.traffic?.moving() ?? [];
    for (const { sprite, heading } of cars) {
      sprite.setTint(this.light.onBody(sprite.x, sprite.y).tint);
      let beam = this.headlights.get(sprite);
      if (dark > 0.3) {
        beam ??= this.light.map.add({ x: sprite.x, y: sprite.y, rx: 34, ry: 20, color: 0xfff0c8, power: 0.8 });
        this.headlights.set(sprite, beam);
        beam.x = sprite.x + heading.x * 30;
        beam.y = sprite.y + heading.y * 26;
        beam.on = 1;
        this.light.map.touch();
      } else if (beam) beam.on = 0;
    }
    for (const [sprite, beam] of this.headlights) if (!cars.some((c) => c.sprite === sprite)) beam.on = 0;
    cast.push(...this.railroad?.shine() ?? []);
    this.light.shadows.update(cast, time);
    this.light.update(time);
  }

  private runClock(ms: number): void {
    const { hour, minute } = this.clock;
    this.clock.tick(ms);
    if (this.clock.minute === minute && this.clock.hour === hour) return;
    this.residents.onMinute();
    if (!this.sweep) this.showHour(this.clock.fractionalHour());
    if (this.clock.hour !== hour) {
      this.syncPartOfDay();
      this.residents.onHour();
    }
  }

  /* ── The clock and the sky ────────────────────────────────── */

  /**
   * Set the clock. Between two recorded beats the light passes through every
   * hour in between: shadows swing, windows come on, a night goes by. Seeks
   * and reduced motion land on the hour.
   */
  setWorldTime(h: number, m = 0, opts: boolean | SetWorldTimeOptions = {}): void {
    const o: SetWorldTimeOptions = typeof opts === "boolean" ? { applyRoutines: opts } : opts;
    const month = this.clock.month();
    this.clock.setTime(h, m, { day: o.day, date: o.date });
    const next = this.clock.month();
    if (next !== null && next !== month && this.map) this.setSeason(seasonForDate(this.clock.date));
    if ((o.applyRoutines ?? true) && !DEMO_MODE) this.residents?.onMinute();
    this.syncPartOfDay();
    this.residents?.onHour();
    this.headFor(this.clock.fractionalHour(), Boolean(o.silent));
  }

  /** The day's story is over before its evening is: let the light go on down
   *  to the hour when every window is lit. The clock keeps the record's time,
   *  and the next beat takes the night on from here. */
  letEveningFall(ms = 3400): void {
    const gone = (this.sky - 12 + 24) % 24;
    if (gone < (21.4 - 12) && this.sky >= 12) this.headFor(21.4, false, ms);
  }

  /** The story is about to begin: the town as it is just before it wakes. */
  firstLight(): void {
    this.waiting = true;
    if (this.motionReduced || reducedMotion() || this.captureMode) return;
    this.sweep = undefined;
    this.showHour(FIRST_LIGHT);
  }

  private headFor(hour: number, silent: boolean, within?: number): void {
    const first = this.waiting && !silent;
    if (first) this.waiting = false;
    if (silent || this.motionReduced || reducedMotion() || this.captureMode || !this.light) {
      this.sweep = undefined;
      this.showHour(hour);
      return;
    }
    // Always forward: half past six to half past seven is a whole night. Only
    // a story's first hour is reached by the shorter way round.
    const ahead = (((hour - this.sky) % 24) + 24) % 24;
    const span = first && ahead > 12 ? ahead - 24 : ahead;
    if (Math.abs(span) < 0.02) return;
    this.sweep = { from: this.sky, span, t: 0, ms: within ?? (first ? SUNRISE_MS : Phaser.Math.Clamp(span * SKY_MS_PER_HOUR, SKY_MIN_MS, SKY_MAX_MS)) };
  }

  private advanceSky(ms: number): void {
    const s = this.sweep;
    if (!s) return;
    s.t = Math.min(1, s.t + ms / s.ms);
    const e = s.t < 0.5 ? 2 * s.t * s.t : 1 - (-2 * s.t + 2) ** 2 / 2;
    this.showHour((s.from + s.span * e + 24) % 24);
    if (s.t >= 1) this.sweep = undefined;
  }

  private showHour(hour: number): void {
    this.sky = hour;
    this.light?.setTime(hour, this.weather?.kind);
    this.ambience?.setLamps(this.light?.now.lamps ?? 0);
    this.traffic?.setLamps(this.light?.now.lamps ?? 0);
    this.railroad?.setLamps(this.light?.now.lamps ?? 0);
  }

  private syncPartOfDay(): void {
    const part = this.clock.partOfDay();
    this.ambience?.setPartOfDay(part);
    this.civic?.setPartOfDay(part);
    this.passersby?.setHour(this.clock.fractionalHour());
  }

  setWeather(w: WeatherKind, now = false): void {
    if (!this.weather || (this.weather.kind === w && !now)) return;
    this.weather.set(w, now);
    this.light.setTime(this.sky, w);
    this.ambience?.setLamps(this.light.now.lamps);
    this.traffic?.setLamps(this.light.now.lamps);
    this.railroad?.setLamps(this.light.now.lamps);
  }

  /** Play what is on stage at this many times real speed; 0 holds it. */
  setPace(speed: number): void {
    this.pace = Math.max(0, speed);
    this.time.timeScale = this.pace;
    this.tweens.timeScale = this.pace;
  }

  setSeason(season: Season): void {
    if (season === this.season) return;
    this.season = season;
    // A ground nobody painted in advance needs its tiles first.
    if (TileArt.missing(this, GROUND_SHEETS).length > 0) {
      this.fetchSheets(GROUND_SHEETS);
      this.load.once(Phaser.Loader.Events.COMPLETE, () => { if (this.season === season) this.repaint(); });
      this.load.start();
    } else this.repaint();
  }

  private repaint(): void {
    if (!this.map.setSeason(this.season)) return;
    this.dress();
    this.light.setRoofs(this.map.roofs);
    this.light.shadows.setWalls(this.map.walls);
    this.showHour(this.sky);
  }

  private refreshHomes(): void {
    const { occupied, leanings } = this.residents.homes();
    this.light.setHomes(new Set(occupied.keys()), leanings);
  }

  /** Warm light spills out for a moment as a door opens. */
  private openDoor(at: Pt): void {
    this.ears?.door(at);
    if (reducedMotion()) return;
    const glow = this.light.map.add({ kind: "window", x: at.x, y: at.y - 18, rx: 16, ry: 24, color: 0xffc27a, power: 0.9 });
    this.time.delayedCall(420, () => this.light.map.remove(glow));
  }

  /* ── The town's data and its people ───────────────────────── */

  setTownData(data: TownData): void {
    if (!data?.landmarks?.length) return;
    this.landmarks = data.landmarks.slice();
    if (!this.scene?.isActive?.() || !this.map) return;
    const same = JSON.stringify(this.landmarks) === JSON.stringify(this.map.landmarks);
    if (same) return;
    this.map.setLandmarks(this.landmarks);
    this.sight = undefined;
    this.sites.clear();
    this.light.setWindows(this.map.windows());
    this.residents.reseat();
    if (this.ears) this.ears = new Ears(this.data_.townId, this.season, this.map);
  }

  hasAgent(agentId: string): boolean { return this.agentSprites.has(agentId); }
  addAgent(agent: Resident): void { this.residents.add(agent); }
  departResident(agentId: string): void { this.residents.depart(agentId); }
  arriveResident(agent: Resident, to: string, x?: number, y?: number): void { this.residents.arrive(agent, to, x, y); }
  moveAgent(agentId: string, to: string, x?: number, y?: number): void { this.residents.move(agentId, to, x, y); }
  bootstrapResidents(agents: Resident[]): void { if (this.residents.bootstrap(agents)) this.passersby.start(); }

  /** Match the reducer after a seek or a gap: durable state, no replays. */
  syncReplayState(
    agents: Resident[],
    positions: Record<string, { location: string; x?: number; y?: number }>,
    clock: { hour: number; minute: number; day?: number | null; date?: string | null } | null,
    weather: WeatherKind,
  ): void {
    this.polls.reset();
    this.staging.clear();
    this.sayings.clear();
    this.motes.clear();
    this.threads.clear();
    this.board.clear();
    this.director.reset();
    // The clock first: what people do where depends on the hour.
    if (clock) this.setWorldTime(clock.hour, clock.minute, { applyRoutines: false, silent: true, day: clock.day, date: clock.date });
    this.setWeather(weather, true);
    this.residents.sync(agents, positions);
    if (agents.length > 0) this.passersby.start();
    this.refreshHomes();
    if (!this.player && this.rig.mode === "story") this.director.town({ cut: true });
  }

  clearAgents(): void {
    this.staging.clear();
    this.residents.clear();
  }

  private allBodies(): AgentSprite[] { return [...this.agentSprites.values(), ...this.passersby.bodies]; }

  /** Whoever could be looked at, and how much they are worth looking at. */
  private outAndAbout(): Array<Pt & { weight: number }> {
    const strangers = new Set(this.passersby?.bodies);
    return this.allBodies().filter((b) => b.active && b.visible && !b.isIndoors())
      .map((b) => ({ x: b.x, y: b.y - 14, weight: strangers.has(b) ? 1 : this.staging.inConversation(b.agentId) ? 4 : 2 }));
  }

  private withBody(id: string, fn: (b: AgentSprite) => void): void {
    const b = this.agentSprites.get(id);
    if (b?.active && b !== this.player) fn(b);
  }

  /** Where they stand is where they belong; the crowd leaves them there. */
  /** In a talk, in the queue, or in a chair: someone else makes the room. */
  private isAnchored(b: AgentSprite): boolean {
    return b.getActivity() === "talking" || b.getManner() === "sit" || this.staging.inConversation(b.agentId) || this.polls.has(b.agentId);
  }

  private bond(a: string, b: string): { agree: boolean; opposed: boolean } {
    const sa = this.agentSprites.get(a)?.getStance();
    const sb = this.agentSprites.get(b)?.getStance();
    if (!sa || !sb) return { agree: false, opposed: false };
    const both = !sa.undecided && !sb.undecided;
    return { agree: sa.optionId === sb.optionId || (sa.undecided && sb.undecided), opposed: both && sa.optionId !== sb.optionId };
  }

  /* ── Conversations ────────────────────────────────────────── */

  private meetingPoints(ids: string[], location: string | undefined, near: Pt, kind: TalkKind): Pt[] {
    const { map } = this;
    const stated = location ? map.resolve(location) : undefined;
    const votes = ids.map((id) => this.residents.people.get(id)?.location).filter((l): l is string => Boolean(l));
    const majority = [...new Set(votes)].sort((a, b) => votes.filter((v) => v === b).length - votes.filter((v) => v === a).length)[0];
    const place = stated ?? majority ?? map.nearest(near)?.name;
    if (!place) return [map.freeNear(near.x, near.y)];
    // Whoever is only standing about makes room for a talk that will be heard.
    // The rest take what is free, and leave the best of it for one that will.
    const sites = this.sitesAt(place);
    const open = kind === "staged"
      ? cornerFor(sites.filter((s) => !map.spots.taken(s, 52, ids, ["chat", "queue"])), ids)
      : sites.slice(1).filter((s) => !map.spots.taken(s, 40, ids)).sort((a, b) => Math.hypot(a.x - near.x, a.y - near.y) - Math.hypot(b.x - near.x, b.y - near.y));
    if (open.length > 0) return open;
    // People already here keep to their end of it; strangers meet by the door.
    const spread = ids.some((id) => { const b = this.agentSprites.get(id); return b && Math.hypot(b.x - near.x, b.y - near.y) > 160; });
    const about = spread ? map.door(place) ?? near : near;
    const [a, b] = map.spots.reserveChatPair(place, [ids[0], ids[1]], about);
    return [{ x: Math.round((a.x + b.x) / 2), y: Math.round((a.y + b.y) / 2) }];
  }

  /** Where to set a conversation at a place, the best first. */
  private sitesAt(place: string): Site[] {
    const known = this.sites.get(place);
    if (known) return known;
    const { map } = this;
    const lm = map.landmark(place);
    const marked = new Map<string, Pt[]>();
    for (const s of map.spots.spotsOf(place, "chat")) if (s.pair) marked.set(s.pair, [...(marked.get(s.pair) ?? []), s]);
    const found = lm ? scout({
      box: { x: lm.x, y: lm.y, w: lm.width, h: lm.height },
      door: map.frontDoor(place),
      marked: [...marked.values()].map((p) => ({ x: Math.round((p[0].x + p[p.length - 1].x) / 2), y: Math.round((p[0].y + p[p.length - 1].y) / 2) })),
    }, {
      free: (x, y) => map.isFooting(x, y),
      near: (from, to) => map.strollable(from, to),
      hidden: (at) => this.view.hidden(at),
    }) : [];
    this.sites.set(place, found);
    return found;
  }

  /** What stands in front of whom, worked out the first time it matters. */
  private get view(): Sight { return (this.sight ??= this.map.sight()); }
  sightOf(at: Pt): Hidden { return this.view.hidden(at); }

  /** A recorded conversation begins. The story decides if it is heard. */
  handleConversationStarted(
    conversation: { id?: string; participants: string[]; location?: string; topic?: string }, cue: TalkCue = { staged: true },
  ): void {
    if (!Array.isArray(conversation?.participants)) return;
    const staged = cue.staged !== false && !(this.captureMode && this.staging.hasStaged());
    // Nobody is called out of the line at the polls for small talk.
    if (!staged && conversation.participants.some((id) => this.polls.has(id))) return;
    const place = conversation.location ? this.map.resolve(conversation.location) : undefined;
    const listeners = staged && cue.turned && place
      ? this.residents.at(place).filter((id) => !conversation.participants.includes(id))
      : [];
    // With reduced motion nobody walks up: they are together already.
    const there = Boolean(cue.underway) || this.lastMotion;
    this.jumped = there;
    const talk = this.staging.begin({
      ...conversation, turned: cue.turned, before: cue.before, within: cue.within, underway: there && staged, brief: cue.brief, listeners,
    }, staged ? "staged" : "murmur");
    this.jumped = false;
    if (!talk || !staged) return;
    for (const id of talk.people) this.polls.calledAway(id);
    this.tellPage(talk);
    this.residents.makeRoom(talk.mid, Boolean(cue.underway));
    if (this.player) this.events.emit("talk-offer", { id: talk.id, people: talk.people });
    else if (!cue.underway) this.director.place(talk.mid);
  }

  /**
   * Two people the story will come to before long. Whoever of them is `free`
   * sets off now, and waits for the other where it will be heard. `near` puts
   * them within that many steps of it already: a new day, and they are just
   * coming up the street. False while they cannot come yet.
   */
  callToTalk(
    talk: { id: string; participants: string[]; location: string; topic?: string },
    cue: { free: string[]; turned?: string; before?: number; within?: number; near?: number },
  ): boolean {
    if (this.player || this.captureMode || this.lastMotion) return false;
    const { free, near, ...rest } = cue;
    if (talk.participants.some((id) => !this.agentSprites.get(id)?.active) || free.some((id) => this.polls.has(id))) return false;
    const met = this.staging.get(talk.id) !== undefined;
    const begun = this.staging.begin({ ...talk, ...rest, free, coming: true }, "murmur");
    if (!begun) return false;
    if (!met) this.residents.makeRoom(begun.mid, near !== undefined);
    if (near !== undefined) for (const id of free) this.withBody(id, (b) => b.nearlyThere(near));
    return true;
  }

  /** Only a talk that is on this stage can end here. */
  handleConversationEnded(conversationId: string, summary?: string): void {
    this.staging.end(conversationId, { summary });
  }

  /** The playhead waits for people to arrive before anyone speaks. */
  isStageReady(conversationId?: string): boolean {
    return this.lastMotion || this.staging.isReady(conversationId);
  }

  /** Which talk the stage is with, and how much of it has been heard: the
   *  page beside a live town keeps to it. */
  private tellPage(talk: Talk, over = false): void {
    if (talk.kind === "staged") this.events.emit("talk-heard", { id: talk.id, lines: talk.said, over } satisfies TalkHeard);
  }

  private afterTalk(talk: Talk): void {
    if (this.player) this.events.emit("talk-offer", null);
    if (talk.kind !== "staged") return;
    this.tellPage(talk, true);
    this.events.emit("parted", talk);
    const moved = talk.turned ? this.agentSprites.get(talk.turned) : undefined;
    if (moved) {
      this.director.close(moved);
      this.director.release(5200);
    } else this.director.release(1800);
  }

  /** A line from the record. `pages` are whole sentences, one breath each. */
  showAgentSpeech(
    agentId: string, text: string | string[], duration?: number, tone: BubbleSentiment = "neutral", last = false, gloss?: string[],
  ): void {
    const pages = Array.isArray(text) ? text : [text];
    this.staging.line(agentId, pages, { tone, holdMs: duration, last, gloss });
    this.withBody(agentId, (b) => this.ears?.card(b));
  }

  /** Something one person said stays with another: the cause of a change. */
  keepWord(fromId: string | null, toId: string, color: string | null, still = false): void {
    const to = this.agentSprites.get(toId);
    if (!to) return;
    const from = fromId ? this.agentSprites.get(fromId) : undefined;
    this.motes.give(from && from.visible ? from.fxOrigin() : null, to, color, still);
  }

  /** Light up who moved whom, person to person across the town. `hold` keeps
   *  them up, with the light down, until they are put away. */
  showThreads(threads: Thread[], opts: { hold?: boolean } = {}): void {
    this.threads.show(threads, (id) => {
      const b = this.agentSprites.get(id);
      return b?.active ? { x: b.x, y: b.y } : null;
    }, { ...opts, hush: 0.58 * (1 - 0.8 * this.light.now.lamps) });
    if (opts.hold && !this.player) this.resetCamera();
  }

  hideThreads(): void { this.threads.release(); }

  /** How much they are carrying around from other people. */
  keptBy(agentId: string): number {
    const b = this.agentSprites.get(agentId);
    return b ? this.motes.count(b) : 0;
  }

  /**
   * An opinion moved. Returns what it meant: a small tick of confidence, a
   * first stance, or a real change of mind, which gets the stage to itself.
   */
  updateAgentOpinion(
    agentId: string,
    next: string | { candidate: string; confidence?: number },
    prev?: { candidate: string; confidence?: number } | null,
    /** This is the moment being told. */
    told = false,
  ): StanceChange {
    const op = typeof next === "string" ? { candidate: next, confidence: 80 } : next;
    const body = this.agentSprites.get(agentId);
    const to = this.stanceFor(op.candidate, op.confidence);
    const from = prev ? this.stanceFor(prev.candidate, prev.confidence) : body?.getStance() ?? null;
    const kind: StanceChange = typeof next === "string" ? "flip" : stanceChangeKind(from, to);
    if (!body) return kind;
    if (kind === "flip" || kind === "settle") {
      // The ring takes its colour from what sinks into it.
      if (this.motes.count(body) > 0) this.sinkIn(agentId);
      this.motes.whenSunk(body, () => {
        body.setStance(to, kind);
        if (told) this.ears?.mind(body);
      });
    } else body.setStance(to, kind);
    return kind;
  }

  /** What they carry begins to sink in: the breath before a change of mind. */
  sinkIn(agentId: string): void {
    this.withBody(agentId, (b) => {
      b.playGesture("think");
      this.motes.sink(b);
    });
  }

  /** How long that breath is. */
  sinkMs(agentId: string): number {
    const b = this.agentSprites.get(agentId);
    return b ? this.motes.sinkMs(b) : 0;
  }

  /** Come close for a change of mind, and stay until it has settled. */
  playOpinionShiftBeat(agentId: string): void {
    if (this.player || this.captureMode) return;
    this.withBody(agentId, (b) => {
      if (b.isIndoors()) return;
      this.residents.intoView(agentId, (at) => this.view.clear(at));
      this.director.close(b);
      this.director.release(4200);
    });
  }

  /** Be with someone for a moment that is theirs. */
  watch(agentId: string, ms: number): void {
    if (this.player || this.captureMode) return;
    this.withBody(agentId, (b) => {
      const look = () => {
        if (!b.active) return;
        if (!b.isWalking()) b.face("down");
        this.director.close(b);
        this.director.release(ms);
      };
      if (!b.isIndoors()) {
        this.residents.makeRoom(b, false, agentId);
        this.residents.intoView(agentId, (at) => this.view.clear(at));
        return look();
      }
      // Their moment is not behind a wall: they come out on the step, beside
      // whoever is on it already, and go back in when it has passed.
      const crowded = this.isOccupied(b.x, b.y, 24, b) || !this.view.clear(b);
      const step = crowded ? this.map.freeNear(b.x, b.y, (x, y) => this.isOccupied(x, y, 26, b) || !this.view.clear({ x, y })) : b;
      b.stepOut(look);
      b.stopAt(step.x, step.y);
      this.time.delayedCall(ms + 1500, () => { if (b.active && !this.staging.inConversation(agentId)) this.residents.goHome(agentId); });
    });
  }

  /** The page turns to another day. */
  turnDay(): void { this.ears?.day(); }

  /** The street empties as the light goes. */
  nightfall(): void {
    if (this.captureMode) return;
    this.residents.nightfall();
    this.passersby.nightfall();
  }

  /** And fills again in the morning, with everybody where the new day has
   *  them. What people were told yesterday they still carry. */
  wake(agents: Resident[], positions: Record<string, { location: string; x?: number; y?: number }>): void {
    this.polls.reset();
    this.staging.clear();
    this.residents.wake(agents, positions);
    this.passersby.start();
    this.refreshHomes();
  }

  /** Step back to the whole town. */
  widen(): void {
    if (this.player || this.captureMode || this.staging.hasStaged()) return;
    this.director.town();
  }

  reactAgent(agentId: string, kind: EmotionalResponse, impact?: VoteImpact): void { this.withBody(agentId, (b) => b.react(kind, impact)); }
  showAgentEmote(agentId: string, type: "reflecting" | "opinion_changed"): void { this.withBody(agentId, (b) => b.showEmote(type)); }
  playGesture(agentId: string, gesture: GestureKind): void { this.withBody(agentId, (b) => b.playGesture(gesture)); }
  setAgentActivity(agentId: string, activity: AgentActivity): void { this.withBody(agentId, (b) => b.setActivity(activity)); }

  /** Passing something on to the next town over. */
  handleCrossTownGossip(evt: { from_agent: string; message: string }): void {
    if (this.staging.hasStaged()) return;
    this.withBody(evt.from_agent, (b) => {
      if (b.isIndoors() || this.staging.inConversation(evt.from_agent)) return;
      b.hold("phone");
      b.say([evt.message], { kind: "remark" });
      this.time.delayedCall(4200, () => { if (b.active && !this.staging.inConversation(evt.from_agent)) b.releaseHold(); });
    });
  }

  /**
   * News arrives the way news does: a sheet on the board, papers unfolding,
   * phones coming out, one person after another as word gets round.
   */
  playNewsBeat(): void {
    this.ears?.news();
    const board = this.map.anchors.find((a) => a.kind === "noticeboard");
    const from = board ?? { x: WORLD_W / 2, y: WORLD_H / 2 };
    const out = [...this.residents.people.values()].map((p) => p.body)
      .filter((b) => b.active && !b.isIndoors() && !b.isWalking() && !this.staging.inConversation(b.agentId));
    for (const b of out) {
      const wait = 260 + Math.hypot(b.x - from.x, b.y - from.y) * 5;
      this.time.delayedCall(reducedMotion() ? 0 : wait, () => {
        if (!b.active || b.isWalking() || this.staging.inConversation(b.agentId)) return;
        b.hold(fnv1a(b.agentId) % 3 === 0 ? "read" : "phone");
        this.time.delayedCall(4200, () => { if (b.active && !this.staging.inConversation(b.agentId)) b.releaseHold(); });
      });
    }
    if (!board || this.player || this.captureMode) return;
    this.director.place({ x: board.x, y: board.y });
    this.director.release(3600);
  }

  /** The last page: the whole town, from as far back as it goes. */
  playSimEndBeat(): void { if (!this.player && !this.captureMode) this.director.town(); }

  /* ── The election in the world ────────────────────────────── */

  applyEnvironmentState(env: CivicEnv, agents: AgentState[], opts: { animate: boolean }): void {
    const residents: CivicResident[] = agents.filter((a) => a.town === this.data_.townId).map((a) => {
      const s = this.stanceFor(a.opinion?.candidate, a.opinion?.confidence);
      return { id: a.id, home: a.routine?.[0]?.location ?? a.location ?? "", optionId: s.optionId, color: s.color, undecided: s.undecided };
    });
    this.lastCivic = { env, residents };
    this.civic?.apply(env, residents, opts);
    const kiosk = env.phase === "news" ? this.map.anchors.find((a) => a.kind === "noticeboard") : undefined;
    this.passersby.board = kiosk ? { x: kiosk.x, y: kiosk.y + 24 } : null;
  }

  getCivicState() { return this.civic?.snapshot() ?? null; }
  startBallotProcession(order: string[]): void { this.polls.open(order); }

  /** Their moment at the box is coming: they get in line. */
  callToPolls(agentId: string, opts: { there?: boolean; within?: number } = {}): boolean { return !this.player && this.polls.call(agentId, opts); }

  /** A ballot on the record. The one the story follows gets the camera. */
  castBallot(agentId: string, opts: { lead?: boolean; within?: number } = {}): void {
    const coming = this.polls.cast(agentId, opts);
    const box = this.civic?.getVotingPlace();
    if (opts.lead && coming && box) this.director.place(box);
  }
  /** The voter the story is with has got there, or was never going to walk. */
  isAtTheBox(agentId: string): boolean { return this.lastMotion || this.polls.hasArrived(agentId); }
  celebrateResults(winnerId: string): void { this.polls.result(winnerId); }

  markDecided(agentIds: string[], mode: "silent" | "stamp" = "silent"): void {
    let i = 0;
    for (const id of agentIds) this.withBody(id, (b) => {
      if (b.isDecided() || (mode === "stamp" && this.polls.has(id))) return;
      if (mode === "silent" || reducedMotion()) return b.setDecided(b.getStance().optionId, "silent");
      this.time.delayedCall(90 * i++, () => { if (b.active && !b.isDecided()) b.setDecided(b.getStance().optionId, "stamp"); });
    });
  }

  /** Options and their colours, from the scenario. */
  setOptionColors(colors: Record<string, string>, undecidedId?: string): void {
    this.optionColors = colors ?? {};
    if (undecidedId) this.undecidedId = undecidedId;
    for (const b of this.agentSprites.values()) {
      if (b === this.player) continue;
      const s = b.getStance();
      b.setStance(this.stanceFor(s.optionId, s.confidence), "silent");
    }
  }

  private stanceFor(candidate?: string, confidence?: number): StanceState {
    const undecided = !candidate || candidate === this.undecidedId || !this.optionColors[candidate];
    return {
      optionId: candidate ?? "",
      color: undecided ? this.optionColors[this.undecidedId] ?? "#D1D5DB" : this.optionColors[candidate!],
      confidence: Number.isFinite(confidence) ? Number(confidence) : 0,
      undecided,
    };
  }

  /* ── A live town's own small talk ─────────────────────────── */

  private maybeEncounter(): void {
    const now = stageNow(this);
    if (this.staging.hasStaged() || now - this.lastEncounterAt < 30_000) return;
    const free = [...this.residents.people.entries()].filter(([id, p]) =>
      p.location && p.body.active && !p.body.isWalking() && !p.body.isIndoors() && !this.staging.inConversation(id)
      && ["idle", "eating"].includes(p.body.getActivity()) && now - (p.metAt ?? -Infinity) > 60_000);
    Phaser.Utils.Array.Shuffle(free);
    let pick: { a: string; b: string; concern?: string; tie?: string } | undefined;
    for (let i = 0; i < free.length && !pick?.concern && !pick?.tie; i++) {
      for (let j = i + 1; j < free.length; j++) {
        const [a, pa] = free[i];
        const [b, pb] = free[j];
        if (pa.location !== pb.location) continue;
        const found = { a, b, concern: sharedConcernKey(pa.topConcerns, pb.topConcerns), tie: relationshipKind(pa.relationships?.[b] ?? pb.relationships?.[a]) };
        pick ??= found;
        if (found.concern || found.tie) { pick = found; break; }
      }
    }
    if (!pick) return;
    this.lastEncounterAt = now;
    const talk = this.staging.begin({ participants: [pick.a, pick.b] }, "staged");
    if (!talk) return;
    for (const id of [pick.a, pick.b]) (this.residents.people.get(id) as { metAt?: number }).metAt = now;
    const lines = pickExchange(pick.concern, pick.tie);
    this.staging.line(pick.a, [lines.a]);
    this.staging.line(pick.b, [lines.b]);
    this.staging.end(talk.id);
  }

  /* ── You ──────────────────────────────────────────────────── */

  addPlayer(profile: UserProfile): void {
    if (!this.scene?.isActive?.() || !this.map) {
      this.pendingPlayer = profile;
      return;
    }
    const who = [profile.agentId, profile.name, profile.spriteKey, profile.outfitKey].join("|");
    if (this.player) {
      if (this.playing === who) return;
      // Somebody new has moved in, or the same person has changed.
      this.agentSprites.delete(this.player.agentId);
      this.player.destroy();
      this.player = null;
    }
    this.playing = who;
    // Clear of the crowd, so the first thing a visitor does is walk up to it.
    const first = this.landmarks.find((l) => l.type !== "road") ?? this.landmarks[0];
    const door = (first && this.map.door(first.name)) ?? { x: WORLD_W / 2, y: WORLD_H / 2 };
    const at = this.map.freeNear(door.x + 60, door.y + 24, (x, y) => this.isOccupied(x, y, 60));
    this.player = new PlayerSprite(this, at.x, at.y, {
      id: profile.agentId, name: profile.name, look: playerLook(profile.spriteKey, profile.agentId || profile.name, profile.outfitKey),
    }, {
      blocked: (x, y, pad) => this.map.isBlocked(x, y, pad),
      nearestResident: (x, y, r) => this.getNearbyAgent(x, y, r)?.sprite ?? null,
      nearestDoor: (x, y, r) => this.map.nearest({ x, y }, r)?.name ?? null,
    });
    this.player.setPathResolver((from, to, opts) => this.map.route(from, to, opts));
    if (this.captureMode) this.player.inputEnabled = false;
    this.agentSprites.set(profile.agentId, this.player);
    this.director.on = false;
    if (!this.captureMode) {
      this.rig.follow(() => {
        const p = this.player;
        const v = p?.velocity();
        return p ? { x: p.x, y: p.y, vx: v?.x, vy: v?.y } : null;
      });
    }
    this.events.emit("player-spawned");
  }

  getPlayerSprite(): PlayerSprite | null { return this.player; }
  setPlayerInputEnabled(on: boolean): void { if (this.player) this.player.inputEnabled = on; }
  getProximityAgentId(): string | null { return this.player?.nearbyId ?? null; }

  /** A tap on open ground walks there; on a building, to its door. */
  private onTap(p: Phaser.Input.Pointer, over: unknown[] = []): void {
    const you = this.player;
    if (!you?.inputEnabled || over.length > 0 || you.steering || p.getDuration() > 260) return;
    const lm = this.map.landmarkAt(p.worldX, p.worldY);
    const to = (lm && this.map.door(lm.name)) ?? this.map.grid.nearestWalkable(p.worldX, p.worldY, 64) ?? { x: p.worldX, y: p.worldY };
    if (Math.hypot(to.x - you.x, to.y - you.y) >= 12) you.moveToPosition(to.x, to.y);
  }

  getNearbyAgent(px: number, py: number, radius: number): { agentId: string; sprite: AgentSprite } | null {
    let best: { agentId: string; sprite: AgentSprite } | null = null;
    let bestD = radius;
    for (const [agentId, sprite] of this.agentSprites) {
      if (sprite === this.player || !sprite.active || sprite.isIndoors()) continue;
      const d = Math.hypot(px - sprite.x, py - sprite.y);
      if (d < bestD) { bestD = d; best = { agentId, sprite }; }
    }
    return best;
  }

  private isOccupied(x: number, y: number, clearance: number, except?: AgentSprite): boolean {
    return this.allBodies().some((b) => {
      if (b === except || !b.active || b.isIndoors()) return false;
      if (Math.hypot(x - b.x, y - b.y) < clearance) return true;
      const goal = b.getReservedTarget();
      const mate = b.getCompanionPoint();
      return Boolean((goal && Math.hypot(x - goal.x, y - goal.y) < clearance) || (mate && Math.hypot(x - mate.x, y - mate.y) < clearance));
    });
  }

  /**
   * Go and see someone. A player walks up and stands beside them, never in
   * front; a spectator's camera goes over. Somebody indoors comes out on the
   * step. They stay until `takeLeave`. `onReady` fires on arrival.
   */
  approachAgent(agentId: string, onReady?: () => void): boolean {
    const who = this.agentSprites.get(agentId);
    if (!who || who === this.player) return false;
    if (this.company && this.company !== agentId) this.takeLeave();
    if (!this.staging.inConversation(agentId)) {
      this.company = agentId;
      this.residents.borrow(agentId);
      if (who.isIndoors()) who.stepOut();
    }
    who.setProximityHighlight(true);
    this.time.delayedCall(2600, () => { if (who.active && this.player?.nearbyId !== agentId) who.setProximityHighlight(false); });
    const you = this.player;
    if (!you) {
      this.focusAgent(agentId);
      this.time.delayedCall(reducedMotion() ? 0 : 650, () => onReady?.());
      return true;
    }
    const greet = () => {
      you.faceToward(who.x, who.y);
      who.respondToInteractRequest(you.x, you.y);
      onReady?.();
    };
    if (Math.hypot(you.x - who.x, you.y - who.y) <= INTERACTION_RADIUS * 0.6) {
      greet();
      return true;
    }
    const side = you.x < who.x ? -1 : 1;
    const spot = this.map.freeNear(who.x + side * 22, who.y + 1, (x, y) => this.isOccupied(x, y, 16, you));
    // Across town nobody wants to watch themselves walk: the page turns, and
    // they are coming up the street.
    const way = this.map.route(you, spot) ?? [spot];
    const steps = [{ x: you.x, y: you.y }, ...way];
    const length = way.reduce((sum, p, i) => sum + Math.hypot(p.x - steps[i].x, p.y - steps[i].y), 0);
    if (length <= SHORT_WALK) {
      you.moveToPosition(spot.x, spot.y, greet);
      return true;
    }
    this.rig.turnPage(() => {
      const near = pointBefore(steps, LAST_STEPS);
      you.stopAt(near.x, near.y);
      you.moveToPosition(spot.x, spot.y, greet);
    });
    return true;
  }

  /** The talk is over, and they go on with their day. */
  takeLeave(): void {
    const id = this.company;
    this.company = null;
    if (id && !this.staging.inConversation(id)) this.residents.goHome(id);
  }

  getResidentsAtLandmark(name: string): string[] { return this.residents.at(name); }

  /* ── The camera, from outside ─────────────────────────────── */

  /** Which parts of the canvas the interface is covering, in CSS px. */
  setViewInsets(insets: Partial<Insets>): void { this.rig.setInsets(insets); }

  /** A title page is lying over the picture. */
  setCover(on: boolean): void { this.rig?.setCover(on); }

  /** Stay with one resident as they go about it. */
  focusAgent(agentId: string): void {
    this.withBody(agentId, (b) => {
      if (this.player) return;
      if (this.rig.mode === "free") this.rig.resume({ ms: 0 });
      this.director.beside(b);
    });
  }

  /** Give the camera back to the story. */
  followStory(): void {
    if (this.player) return this.rig.resume();
    this.rig.resume();
    this.director.rejoin();
  }

  /** The player asked to watch a conversation from here. */
  borrowConversationSpotlight(): void {
    const talk = this.staging.staged();
    if (!talk || !this.player) return;
    this.rig.follow(() => (this.player?.isWalking() || !this.staging.get(talk.id)
      ? this.followPlayer()
      : { x: talk.mid.x, y: talk.mid.y - 12 }));
  }

  private followPlayer(): { x: number; y: number } | null {
    const p = this.player;
    this.rig.follow(() => {
      const v = this.player?.velocity();
      return this.player ? { x: this.player.x, y: this.player.y, vx: v?.x, vy: v?.y } : null;
    });
    return p ? { x: p.x, y: p.y } : null;
  }

  zoomCamera(direction: -1 | 1, immediate = false): void { this.rig.zoomBy(direction, { immediate }); }

  resetCamera(immediate = false): void {
    if (this.player) return this.rig.resume({ cut: immediate });
    this.director.reset();
    if (this.rig.mode !== "still") this.rig.resume({ cut: immediate });
    this.rig.frameTown({ cut: immediate });
    if (this.rig.mode === "still") this.rig.refit();
  }

  /** The whole-town shot, on request (captures and the opening). */
  setOverviewMode(on: boolean): void { if (on) this.resetCamera(true); }

  setReducedMotion(enabled: boolean): void {
    this.motionReduced = enabled;
    const still = enabled || reducedMotion();
    this.lastMotion = still;
    this.traffic?.pause(still);
    if (!still) return;
    if (this.sweep) {
      const end = (this.sweep.from + this.sweep.span) % 24;
      this.sweep = undefined;
      this.showHour(end);
    }
    this.rig.halt();
  }

  /** Hold everything for a photograph. */
  freeze(): void {
    this.frozen = true;
    this.rig.halt();
    this.tweens.pauseAll();
    this.anims.pauseAll();
    this.time.paused = true;
    this.traffic?.pause(true);
  }

  /* ── What the interface draws over us ─────────────────────── */

  setSelectedAgent(agentId: string | null): void { this.selected = agentId; }
  setLabelPolicy(policy: "quiet" | "all"): void { this.labelPolicy = policy; }

  /** World point to CSS pixels inside the canvas box. */
  screenFromWorld(x: number, y: number): { x: number; y: number } {
    const cam = this.cameras.main;
    const z = cam.zoom;
    return {
      x: ((x - cam.scrollX) * z + (cam.width / 2) * (1 - z)) / RENDER_DPR,
      y: ((y - cam.scrollY) * z + (cam.height / 2) * (1 - z)) / RENDER_DPR,
    };
  }

  stageView(): StageView {
    const now = stageNow(this);
    const cam = this.cameras.main;
    const scale = cam.zoom / RENDER_DPR;
    const seen = this.rig.seen();
    const color = (b: AgentSprite) => { const s = b.getStance(); return s.undecided ? null : s.color; };
    const view: StageView = {
      scale, width: cam.width / RENDER_DPR, height: cam.height / RENDER_DPR, veil: this.rig.veil, speech: [], names: [], places: [],
    };
    for (const cue of this.board.all()) {
      const b = this.agentSprites.get(cue.agentId);
      if (!b?.active) continue;
      const { page, spoken } = SpeechBoard.progress(cue, now);
      view.speech.push({
        id: cue.id, agentId: cue.agentId, name: b.agentName, color: b === this.player ? null : color(b), kind: cue.kind, tone: cue.tone,
        at: this.screenFromWorld(b.x, b.crownY()), below: this.screenFromWorld(b.x, b.y + 5),
        text: cue.pages[page], gloss: cue.gloss?.[page], page, pages: cue.pages.length, spoken: this.lastMotion ? 1 : spoken,
        onScreen: seen.contains(b.x, b.y - BODY_H / 2),
      });
    }
    const talking = new Set(view.speech.map((s) => s.agentId));
    for (const [id, b] of this.agentSprites) {
      if (!b.active || b.isIndoors() || !b.visible || talking.has(id)) continue;
      // Whoever is in reach has a card beside them already.
      if (id === this.player?.nearbyId) continue;
      const near = this.player && b !== this.player && Math.hypot(b.x - this.player.x, b.y - this.player.y) < 72;
      const strong = b.isHovered() || id === this.selected;
      if (this.labelPolicy !== "all" && !strong && !near) continue;
      if (!seen.contains(b.x, b.y)) continue;
      view.names.push({ id, name: b.agentName, at: this.screenFromWorld(b.x, b.crownY()), color: b === this.player ? null : color(b), strong });
    }
    // Whoever is finding their own way gets a map's lettering. The story says
    // where it is on the page beside it.
    const exploring = this.rig.mode === "free" || this.player !== null;
    for (const lm of exploring ? this.map.landmarks : []) {
      if (lm.type === "road") continue;
      const at = this.map.labels.get(lm.name) ?? { x: lm.x + lm.width / 2, y: lm.y - 6 };
      if (!seen.contains(at.x, at.y)) continue;
      const d = Math.hypot((at.x - seen.centerX) / seen.width, (at.y - seen.centerY) / seen.height) * 2;
      view.places.push({ name: lm.name, at: this.screenFromWorld(at.x, at.y), inside: this.map.spots.agentsAt(lm.name).length, near: Phaser.Math.Clamp(1.25 - d, 0, 1) });
    }
    return view;
  }

  /** Residents as points, for the talk card and anything that maps them. */
  getOverlayData(): Array<{ id: string; name: string; x: number; y: number; visible: boolean; type: "agent" | "landmark" }> {
    return [...this.agentSprites.values()].map((b) => ({ ...b.getOverlayInfo(), visible: false, type: "agent" as const }));
  }

  getMiniMapData(): {
    width: number; height: number;
    landmarks: Array<{ x: number; y: number; w: number; h: number; type: string; color?: string; name: string }>;
    agents: Array<{ id: string; x: number; y: number; color: string }>;
    player?: { x: number; y: number };
  } {
    return {
      width: WORLD_W, height: WORLD_H,
      landmarks: this.landmarks.map((l) => ({ x: l.x, y: l.y, w: l.width, h: l.height, type: l.type, color: l.color, name: l.name })),
      agents: [...this.agentSprites.entries()].filter(([, b]) => b !== this.player).map(([id, b]) => ({ id, x: b.x, y: b.y, color: b.getOpinionColor() })),
      player: this.player ? { x: this.player.x, y: this.player.y } : undefined,
    };
  }

  /** Rendered state only, for captures and the browser tests. */
  getReplaySnapshot() {
    return {
      clock: { hour: this.clock.hour, minute: this.clock.minute },
      calendar: { day: this.clock.day, date: this.clock.date, weekday: this.clock.weekday, sweeping: Boolean(this.sweep) },
      weather: this.weather.kind,
      agents: Object.fromEntries([...this.residents.people.entries()].map(([id, { body: b }]) => [id, {
        x: Math.round(b.x), y: Math.round(b.y),
        activity: b.getActivity(),
        opinionColor: b.getOpinionColor(),
        opinion: b.getStance().optionId,
        speechBubbles: b.getSpeechBubbleCount(),
        stanceTier: b.getStanceTier(),
        confidence: b.getStance().confidence,
        decided: b.isDecided(),
        mood: b.getMood(),
        indoors: b.isIndoors(),
        spot: this.map.spots.placementOf(id)?.spot?.id ?? null,
        look: b.look,
      }])),
      conversationSpotlight: this.staging.hasStaged(),
      camera: { mode: this.rig.mode, zoom: this.cameras.main.zoom / RENDER_DPR },
      civic: this.civic?.snapshot() ?? null,
    };
  }
}
