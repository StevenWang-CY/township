/**
 * clock — time on stage.
 *
 * Whatever the story plays (walking, speaking, waiting a beat) runs on one
 * clock. It keeps the playhead's speed, and when the recording is paused it
 * stops where it is, mid-step and mid-sentence, so nothing is missed while
 * nobody is watching. The camera, the rain and the trees keep real time.
 */
import type Phaser from "phaser";

/** What a scene says after every frame (Phaser.Scenes.Events.POST_UPDATE), for
 *  the page around it, which does not load the engine for a word. */
export const EACH_FRAME = "postupdate";

/** Below four frames a second the story slows down instead of skipping. */
export const LONGEST_FRAME_MS = 250;

const clocks = new WeakMap<Phaser.Scene, number>();

/** Milliseconds of story time this stage has lived through. */
export function stageNow(scene: Phaser.Scene): number {
  return clocks.get(scene) ?? 0;
}

export function advanceStage(scene: Phaser.Scene, ms: number): number {
  const now = stageNow(scene) + ms;
  clocks.set(scene, now);
  return now;
}
