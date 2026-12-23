/**
 * PostcardRail — the postcards, one on top, the rest a swipe away.
 *
 * Choosing a town on the map brings its card up; sliding to a card chooses
 * its town. The same rail is a single card beside a wide map and a strip of
 * them under a phone's.
 */
import { useEffect, useRef, type ReactNode } from "react";
import { reducedMotion } from "../../lib/motion";
import type { TownId } from "../../types/messages";

interface PostcardRailProps {
  towns: readonly TownId[];
  chosen: TownId;
  onChoose: (id: TownId) => void;
  children: (id: TownId) => ReactNode;
}

/** A slide has stopped once nothing has moved for this long. */
const SETTLED_MS = 130;

/** How far a town's card lies from the middle of the rail, in pixels. */
function offCentre(rail: HTMLElement, id: TownId): number | null {
  const card = rail.querySelector<HTMLElement>(`[data-town="${CSS.escape(id)}"]`)?.getBoundingClientRect();
  const frame = rail.getBoundingClientRect();
  return card ? card.left + card.width / 2 - (frame.left + frame.width / 2) : null;
}

export default function PostcardRail({ towns, chosen, onChoose, children }: PostcardRailProps) {
  const rail = useRef<HTMLUListElement>(null);
  /** The card we are on our way to; the ones passed on the way do not count. */
  const bound = useRef<TownId | null>(null);
  const first = useRef(true);

  useEffect(() => {
    const el = rail.current;
    const off = el && offCentre(el, chosen);
    if (!el || off === null || Math.abs(off) < 2) return;
    bound.current = chosen;
    el.scrollBy({ left: off, behavior: first.current || reducedMotion() ? "instant" : "smooth" });
    first.current = false;
  }, [chosen]);

  useEffect(() => {
    const el = rail.current;
    if (!el) return;
    let timer = 0;
    const settle = () => {
      const near = [...towns].sort((a, b) => Math.abs(offCentre(el, a) ?? Infinity) - Math.abs(offCentre(el, b) ?? Infinity))[0];
      if (near && (bound.current === null || bound.current === near)) onChoose(near);
      bound.current = null;
    };
    const onScroll = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(settle, SETTLED_MS);
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.clearTimeout(timer);
      el.removeEventListener("scroll", onScroll);
    };
  }, [towns, onChoose]);

  return (
    <ul ref={rail} className="district-town-cards">
      {towns.map((id) => (
        <li key={id} data-town={id} className={id === chosen ? "is-chosen" : undefined} onFocus={() => onChoose(id)}>
          {children(id)}
        </li>
      ))}
    </ul>
  );
}
