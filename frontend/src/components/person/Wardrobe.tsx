/**
 * Wardrobe — you, in front of the town you are moving to.
 *
 * The figure is the one that will walk its streets. A new face or a change of
 * clothes is put on at once, with a turn on the spot to see it from behind.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { useScenario } from "../../hooks/useScenario";
import type { Facing } from "../../game/people/gait";
import { playerLook } from "../../game/people/look";
import { reducedMotion } from "../../lib/motion";
import { appUrl } from "../../lib/assetUrl";
import Portrait, { Figure } from "../Portrait";
import { lightAt } from "./ground";

export const PORTRAITS = [1, 2, 3, 4, 5, 6] as const;
export type PortraitNumber = (typeof PORTRAITS)[number];

export const OUTFITS = [
  { id: "casual", label: "Everyday clothes" },
  { id: "business", label: "Office clothes" },
  { id: "labor", label: "Work clothes" },
  { id: "parent", label: "Weekend clothes" },
] as const;
export type OutfitId = (typeof OUTFITS)[number]["id"];

/** Once round, and back to face you. */
const TURN: readonly Facing[] = ["right", "up", "left", "down"];
const TURN_MS = 150;

/** Which way they face: round once whenever what they are wearing changes. */
function useTurn(wearing: string): Facing {
  const [facing, setFacing] = useState<Facing>("down");
  const before = useRef(wearing);
  useEffect(() => {
    if (before.current === wearing || reducedMotion()) return;
    before.current = wearing;
    const timers = TURN.map((way, i) => window.setTimeout(() => setFacing(way), i * TURN_MS));
    return () => timers.forEach((t) => window.clearTimeout(t));
  }, [wearing]);
  return facing;
}

interface WardrobeProps {
  town: string;
  portrait: PortraitNumber;
  outfit: OutfitId;
  onPortrait: (n: PortraitNumber) => void;
  onOutfit: (id: OutfitId) => void;
  /** On their way in: they turn and walk into the picture. */
  leaving: boolean;
}

export default function Wardrobe({ town, portrait, outfit, onPortrait, onOutfit, leaving }: WardrobeProps) {
  const { townMeta } = useScenario();
  const meta = townMeta(town);
  const looks = useMemo(() => PORTRAITS.map((n) => playerLook(`char-player-${n}`, "you", outfit)), [outfit]);
  const facing = useTurn(`${portrait}/${outfit}`);
  return (
    <div className="wardrobe">
      <div className="plate wardrobe-plate" data-light={lightAt(9)}>
        <div className="wardrobe-scene">
          <figure className="town-card">
            {/* Drawn at twice its size and cropped to the card, never squeezed. */}
            <div key={town} className="town-card-picture" style={meta.postcardPath ? { backgroundImage: `url("${appUrl(meta.postcardPath)}")` } : undefined} />
            <figcaption>
              <strong>{meta.name}</strong>
              {meta.tagline && <span>{meta.tagline}</span>}
            </figcaption>
          </figure>
          <div className={`wardrobe-you${leaving ? " wardrobe-you--leaving" : ""}`} aria-hidden="true">
            <Figure look={looks[portrait - 1]} scale={7} facing={leaving ? "up" : facing} walking={leaving} seed="you" />
          </div>
        </div>
      </div>

      <div className="wardrobe-choices">
        <fieldset className="wardrobe-faces">
          <legend>Portrait</legend>
          <div>
            {PORTRAITS.map((n) => (
              <label key={n}>
                <input type="radio" name="portrait" value={n} checked={portrait === n} onChange={() => onPortrait(n)} />
                <Portrait agentId={`you-${n}`} look={looks[n - 1]} size={52} />
                <span className="sr-only">Portrait {n}</span>
              </label>
            ))}
          </div>
        </fieldset>
        <label className="field" htmlFor="arrive-outfit">
          <span>Outfit</span>
          <select id="arrive-outfit" className="input" value={outfit} onChange={(e) => onOutfit(e.target.value as OutfitId)}>
            {OUTFITS.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
          </select>
        </label>
      </div>
    </div>
  );
}
