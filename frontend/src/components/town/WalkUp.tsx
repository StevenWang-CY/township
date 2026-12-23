/** Close enough to say hello: the card beside whoever is in reach. */
import Phaser from "phaser";
import { useEffect, useRef, useState } from "react";
import type { TownScene } from "../../game/TownScene";
import type { AgentState } from "../../types/messages";
import ProximityCard from "../ProximityCard";
import { beside } from "./room";
import { around } from "./wordLayer";

/** The card stays a moment after they step away, so the key never dies
 *  without a word. */
const LINGER_MS = 600;
/** Kept clear at the edge of the picture, and between a card and their feet. */
const EDGE = 8;
/** Room to spare before a card that went under their feet goes back up: a step
 *  must not send it to and fro. */
const SPARE = 40;

export default function WalkUp({ scene, lookup, onTalk }: {
  scene: TownScene;
  lookup: (id: string) => AgentState | undefined;
  onTalk: (agentId: string) => void;
}) {
  const [near, setNear] = useState<string | null>(null);
  const [stale, setStale] = useState(false);
  const holder = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let timer = 0;
    const change = (id: string | null) => {
      window.clearTimeout(timer);
      setStale(id === null);
      if (id) setNear(id);
      else timer = window.setTimeout(() => setNear(null), LINGER_MS);
    };
    scene.events.on("proximity-agent", change);
    return () => {
      window.clearTimeout(timer);
      scene.events.off("proximity-agent", change);
    };
  }, [scene]);

  useEffect(() => {
    if (!near) return;
    // Over their hair, or under their feet where there is no room for it.
    let under = false;
    const place = () => {
      const who = scene.agentSprites.get(near);
      const el = holder.current;
      const picture = el?.parentElement;
      if (!who || !el || !picture) return;
      const at = scene.screenFromWorld(who.x, who.crownY() - 4);
      const { offsetWidth: w, offsetHeight: h } = el.firstElementChild as HTMLElement;
      const { top, buttons } = around(picture);
      under = at.y - h - (top || EDGE) < (under ? SPARE : 0);
      const y = under ? scene.screenFromWorld(who.x, who.y).y + EDGE : at.y - h;
      const middle = Math.max(EDGE, Math.min(picture.clientWidth - w - EDGE, at.x - w / 2));
      const x = beside({ x: middle, y, w, h }, buttons, EDGE);
      el.style.transform = `translate3d(${Math.round(x + w / 2)}px, ${Math.round(y + h)}px, 0)`;
    };
    place();
    scene.events.on(Phaser.Scenes.Events.POST_UPDATE, place);
    return () => { scene.events.off(Phaser.Scenes.Events.POST_UPDATE, place); };
  }, [scene, near]);

  const agent = near ? lookup(near) : undefined;
  if (!agent) return null;
  return (
    <div ref={holder} className="walk-up">
      <ProximityCard agent={agent} stale={stale} onTalk={() => onTalk(agent.id)} />
    </div>
  );
}
