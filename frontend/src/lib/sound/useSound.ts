/** The visitor's sound setting, for React. Everything else calls `sound`. */
import { useSyncExternalStore } from "react";
import { sound, type SoundState } from "./index.ts";

const SILENT: SoundState = { on: false, volume: 0, waiting: false };

export interface SoundControls extends SoundState {
  enable(): void;
  disable(): void;
  /** Off if the town can be heard. On if it cannot: because it is off, turned
   *  all the way down, or waiting for a first click. */
  toggle(): void;
  setVolume(volume: number): void;
}

export function useSound(): SoundControls {
  const state = useSyncExternalStore(sound.subscribe, sound.snapshot, () => SILENT);
  return { ...state, enable: sound.enable, disable: sound.disable, toggle: sound.toggle, setVolume: sound.volume };
}
