/**
 * TownLabel — a town on the map: its name, lettered; its ring; its people.
 *
 * The whole town is the button, painted streets and all. A first press puts
 * its postcard on top; pressing a town that is already chosen goes there. A
 * keyboard chooses by arriving, so Enter always means "go".
 */
import { memo, useLayoutEffect, useMemo, useRef, type CSSProperties } from "react";
import type { Look } from "../../game/people/look";
import { useScenario, type ResolvedTownMeta } from "../../hooks/useScenario";
import { Figure } from "../Portrait";
import { capital } from "../../lib/story/words";
import type { TownId } from "../../types/messages";
import Lettering from "./Lettering";
import { leanInWords, type TownMoment } from "./moments";

interface TownLabelProps {
  /** Where the painted town is; without one the name stands in line. */
  place?: CSSProperties;
  meta: ResolvedTownMeta;
  moment: TownMoment;
  /** The name as lettered: in full where there is room for it. */
  name: string;
  chosen: boolean;
  /** CSS pixels per texel for the people in its street; 0 for an empty one. */
  figures: number;
  /** How wide the map is drawn. */
  width: number;
  onChoose: (id: TownId) => void;
  onEnter: (id: TownId) => void;
}

/** Lettering comes no closer than this to the edge of the page. */
const MARGIN = 10;

function TownLabel({ place, meta, moment, name, chosen, figures, width, onChoose, onEnter }: TownLabelProps) {
  const { cast, optionLabel, undecidedId } = useScenario();
  const wasChosen = useRef(false);
  const lettering = useRef<HTMLSpanElement>(null);
  const { now } = moment;
  // Whoever began the talk, and the rest turned toward them. A couple stands
  // together, and the street has room for four.
  const people = useMemo(() => (figures ? moment.people : []).flatMap((id, i) => (
    [cast.lookOf(id), cast.partnerOf(id)].filter((look): look is Look => look !== null).map((look, j) => ({ key: `${id}${j}`, look, first: i === 0 }))
  )).slice(0, 4), [cast, moment.people, figures]);
  const alone = moment.people.length < 2;
  const words = [
    `${meta.name}.`,
    now && `${capital([now.who, now.what].filter(Boolean).join(", "))}.`,
    moment.residents > 0 && `${moment.residents} residents: ${leanInWords(moment.lean, undecidedId, optionLabel)}.`,
  ].filter(Boolean).join(" ");

  // A name that would run off the page is moved in, as on any map.
  useLayoutEffect(() => {
    const el = lettering.current;
    if (!el) return;
    el.style.translate = "";
    const { left, right } = el.getBoundingClientRect();
    const over = Math.max(0, right + MARGIN - document.documentElement.clientWidth) || Math.min(0, left - MARGIN);
    if (over) el.style.translate = `${-over}px`;
  }, [width, name, moment.now]);

  return (
    <button
      type="button"
      className={`atlas-site${chosen ? " atlas-site--chosen" : ""}`}
      style={place}
      aria-label={words}
      aria-current={chosen ? "true" : undefined}
      onPointerDown={() => { wasChosen.current = chosen; }}
      onFocus={() => onChoose(meta.id)}
      onClick={(event) => {
        // A key press reports no clicks: focus has already chosen the town.
        const go = event.detail === 0 ? chosen : wasChosen.current;
        if (go) onEnter(meta.id);
        else onChoose(meta.id);
      }}
    >
      {people.length > 0 && (
        <span className="atlas-people" aria-hidden="true">
          {people.map(({ key, look, first }) => (
            <Figure key={key} look={look} seed={key} scale={figures} facing={alone ? "down" : first ? "right" : "left"} stance={first ? "idle" : "listen"} />
          ))}
        </span>
      )}
      <Lettering ref={lettering} name={name} moment={moment} />
    </button>
  );
}

export default memo(TownLabel);

