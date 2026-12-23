import Phaser from "phaser";
import { useEffect, useRef } from "react";
import { usePlayback } from "../../demo/DemoPlayerContext";
import type { EngineView } from "../../demo/engine";
import type { TownScene } from "../../game/TownScene";
import type { StageView } from "../../game/town/stageView";
import { WordLayer, type Face } from "./wordLayer";

interface StageWordsProps {
  scene: TownScene;
  /** What a neighbor would call them. */
  shortName: (id: string, name: string) => string;
  /** Pixels at the bottom of the picture that something else covers. */
  floor: number;
}

const pausedOf = (v: EngineView) => v.ready && !v.playing;

/** In texels: a face, and how far under the top of the hair it begins. The
 *  other of a couple stands this far to one side. */
const FACE = 11;
const HAIR = 3;
const BESIDE = 14;

/** Everybody who is standing in the picture. Those on their way somewhere pass
 *  behind a card and come out again. */
function facesOf(scene: TownScene, { scale }: StageView): Face[] {
  const faces: Face[] = [];
  for (const [id, who] of scene.agentSprites) {
    if (!who.active || !who.visible || who.isIndoors() || who.isWalking()) continue;
    const at = scene.screenFromWorld(who.x, who.crownY());
    const face = { id, x: at.x - (FACE / 2) * scale, y: at.y + HAIR * scale, w: FACE * scale, h: FACE * scale };
    faces.push(face);
    if (/ (?:&|and) /.test(who.agentName)) faces.push({ ...face, x: face.x + Math.sign(who.getBounds().centerX - who.x) * BESIDE * scale });
  }
  return faces;
}

/** Speech, names and places over the picture. Moves with it, frame by frame;
 *  the same words are in the page beside it, so readers of the page miss
 *  nothing and this layer stays out of the accessibility tree. */
export default function StageWords({ scene, shortName, floor }: StageWordsProps) {
  const root = useRef<HTMLDivElement>(null);
  const layer = useRef<WordLayer | null>(null);
  // Somebody who stops the town in the middle of a sentence wants to read it.
  const paused = usePlayback(pausedOf, false);
  useEffect(() => {
    if (!root.current) return;
    const words = new WordLayer(root.current, shortName, (view) => facesOf(scene, view));
    layer.current = words;
    const draw = () => words.draw(scene.stageView());
    scene.events.on(Phaser.Scenes.Events.POST_UPDATE, draw);
    return () => {
      scene.events.off(Phaser.Scenes.Events.POST_UPDATE, draw);
      words.destroy();
      layer.current = null;
    };
  }, [scene, shortName]);
  useEffect(() => { if (layer.current) layer.current.floor = floor; }, [floor, scene, shortName]);
  return <div ref={root} className="stage-words" data-paused={paused || undefined} aria-hidden="true" />;
}
