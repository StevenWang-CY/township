/**
 * TownSwitcher — the signpost at the edge of town.
 *
 * One board for each of the other towns, pointing the way it lies on the
 * district map and standing in that order, west to east. A lamp hangs on a
 * board while something is happening there, and the board says what when you
 * lean in to read it.
 */
import { useMemo, useState, type MouseEvent } from "react";
import { Link } from "react-router-dom";
import { useScenario } from "../hooks/useScenario";
import type { TownId } from "../types/messages";
import { fetchPainting, useOverworldAtlas } from "./atlas/overworld";
import { pointsTo } from "./atlas/route";
import { useMoments, type TownStories } from "./atlas/useMoments";
import { shortTownName } from "./atlas/words";
import "./atlas/signpost.css";

export interface TownSwitcherProps {
  current: TownId;
  /** Play the journey there. Follows the link when not given. */
  onGo?: (town: TownId) => void;
  stories?: TownStories;
}

export default function TownSwitcher({ current, onGo, stories }: TownSwitcherProps) {
  const { scenario } = useScenario();
  const towns = useMemo(() => scenario.towns.map((t) => t.id), [scenario]);
  const status = useOverworldAtlas(scenario.id, towns);
  const moments = useMoments(stories);
  const [reading, setReading] = useState<TownId | null>(null);
  const atlas = status.state === "ready" ? status.atlas : null;

  const boards = useMemo(() => {
    const eastward = (id: TownId) => atlas?.sites.find((s) => s.id === id)?.pad.x ?? 0;
    return scenario.towns
      .filter((t) => t.id !== current)
      .sort((a, b) => eastward(a.id) - eastward(b.id))
      .map((t) => ({ id: t.id, name: t.name, points: atlas ? pointsTo(atlas, current, t.id) : "right" }));
  }, [scenario, current, atlas]);

  const lean = (id: TownId | null) => {
    if (id === reading) return;
    setReading(id);
    if (id && atlas) fetchPainting(atlas.image2xUrl ?? atlas.imageUrl);
  };
  const go = (event: MouseEvent, id: TownId) => {
    // Another tab, another window: leave those to the browser.
    if (!onGo || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    onGo(id);
  };
  const news = reading ? moments[reading]?.now : null;

  return (
    // Not before they know their order: a signpost does not turn round.
    <nav className="town-switcher" aria-label="Towns" data-unset={status.state === "loading" || undefined}>
      {boards.map(({ id, name, points }) => {
        const { now, live } = moments[id];
        return (
          <Link
            key={id}
            to={`/town/${id}`}
            className={`signpost signpost--${points}`}
            aria-label={[name, now && [now.who, now.what].filter(Boolean).join(", ")].filter(Boolean).join(": ")}
            onClick={(event) => go(event, id)}
            // Moving, not entering: arriving in a new town puts another board
            // under a pointer that has not stirred.
            onPointerMove={() => lean(id)}
            onPointerLeave={() => lean(null)}
            onFocus={() => lean(id)}
            onBlur={() => lean(null)}
          >
            {live && <i className="signpost-lamp" aria-hidden="true" />}
            <span>{shortTownName(name)}</span>
          </Link>
        );
      })}
      {news && (
        <span className="signpost-note" aria-hidden="true">
          {news.who && <span>{news.who}</span>}
          <span>{news.what}</span>
        </span>
      )}
    </nav>
  );
}
