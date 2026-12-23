/**
 * TownTravel — going from one town to another.
 *
 * A chapter opening. The paper comes over the town you are leaving, a corner
 * of the map lies on it, and the train (or the bus, where there is no line)
 * draws its way across to the next town, whose name is already on the page
 * with what is happening there. Then the paper lifts off the new town.
 *
 * With reduced motion the page is simply there, the way already drawn, long
 * enough to read, and then it is not. The timing is in useJourney.
 */
import { useMemo, type CSSProperties } from "react";
import { paperTint, type Daylight } from "../../game/town/daylight";
import { useScenario } from "../../hooks/useScenario";
import type { TownId } from "../../types/messages";
import Crossing from "./Crossing";
import Lettering from "./Lettering";
import { useOverworldAtlas } from "./overworld";
import { COVER, LIFT, useJourney, type JourneyOptions } from "./useJourney";
import { useLight } from "./useLight";
import { useMoments, type TownStories } from "./useMoments";
import "./travel.css";

export interface TownTravelProps extends JourneyOptions {
  /** The town being left; null when arriving from the atlas or the title. */
  from: TownId | null;
  to: TownId;
  stories?: TownStories;
}

/** The paper is the one the town itself dissolves into at this hour. Dusk is
 *  the one colour nobody can write on, so the page is either day or night. */
function pageAt(light: Daylight): { paper: string; night: boolean } {
  const night = light.lamps >= 0.5;
  return { paper: paperTint(night ? { ...light, lamps: Math.max(light.lamps, 0.85) } : light), night };
}

export default function TownTravel({ from, to, stories, ...journey }: TownTravelProps) {
  const { scenario, townMeta } = useScenario();
  const towns = useMemo(() => scenario.towns.map((t) => t.id), [scenario]);
  const status = useOverworldAtlas(scenario.id, towns);
  const moment = useMoments(stories)[to];
  const light = useLight();
  const { paper, night } = pageAt(light);
  const { phase, progress, skip } = useJourney(journey);

  return (
    // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions -- any press skips it; Escape, Enter and Space do the same
    <div
      className={`travel travel--${phase}${night ? " travel--night" : ""}`}
      style={{ "--cover": `${COVER}ms`, "--lift": `${LIFT}ms`, "--paper": paper } as CSSProperties}
      onClick={skip}
    >
      {status.state === "ready" && <Crossing atlas={status.atlas} from={from} to={to} progress={progress} light={light} />}
      <p className="travel-to" role="status">
        <span className="sr-only">On the way to </span>
        <Lettering name={townMeta(to).name} moment={moment} ring={false} />
        {!moment.now && <span className="travel-last">{moment.last?.text ?? moment.premise}</span>}
      </p>
    </div>
  );
}
