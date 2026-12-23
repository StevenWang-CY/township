/** The words the rest of the app uses to talk to the sound. */
import type { Season } from "../../game/seasonPalette";
import type { WeatherKind, Weekday } from "../../types/messages";
import type { Places, Pt, View } from "./place.ts";

/** What the town looks like this frame. Keep one object and write to it. */
export interface Scene {
  /** 0 to 24, the hour the sky is showing. */
  hour: number;
  season: Season;
  weather: WeatherKind;
  /** 0 the whole town, 1 as near as the camera comes. Read from `view` when left out. */
  closeness?: number;
  weekday?: Weekday | null;
  /** There is a railway station. `places.station` also says where. */
  station?: boolean;
  /** Where trains can be seen: how many have pulled in or out so far. Each is
   *  heard as it happens; without this they keep a timetable of their own. */
  trains?: number;
  /** The town's id: whose robins these are, and when things happen. */
  town?: string;
  /** The rectangle of the map on screen, and what can be heard on it. With
   *  both, everything comes from where it stands. */
  view?: View;
  places?: Places;
}

export type CueName =
  | "step" | "door" | "page" | "pen" | "ballot" | "chair" | "news" | "card"
  /** Someone's mind changed. Three notes, the same for everyone. */
  | "mind"
  /** A page turns and the date changes. */
  | "day";

export interface CueOptions {
  /** Where it happened, on the map. Needs a `view` in the scene. */
  at?: Pt;
  /** Or where it is on screen: -1 left to 1 right, and 0 far to 1 near. */
  x?: number;
  near?: number;
  /** Underfoot, for a step. Weather is added here: wet, snow, dry leaves. */
  on?: "pavement" | "grass" | "wood";
  /** Anyone's id. The same person keeps the same shoes. */
  who?: string;
}

/** Things that go on for a while. Say so every frame while they do. */
export type TrackKind = "car" | "talk";
