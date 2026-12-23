/**
 * PersonDay — the round they make, and how far along it they are.
 */
import { memo } from "react";
import { useScenario } from "../../hooks/useScenario";
import { typeset } from "../../lib/story/cut";
import { passage } from "../town/knit";
import { clockWords } from "./words";
import { minutesOf, stopAt, type Stop } from "./record";

interface PersonDayProps {
  routine: readonly Stop[];
  hour: number;
  minute: number;
}

/** A stop in another town is written "parsippany: Corporate Park". */
const ELSEWHERE = /^([a-z0-9-]+): (.+)$/;

function PersonDay({ routine, hour, minute }: PersonDayProps) {
  const { townMeta } = useScenario();
  const now = stopAt(routine, hour, minute);
  const where = (location: string) => {
    const away = ELSEWHERE.exec(location);
    return typeset(away ? `${away[2]}, ${townMeta(away[1]).short}` : location);
  };
  return (
    <ol className="person-day">
      {routine.map((stop, i) => {
        const at = minutesOf(stop.time);
        return (
          <li key={`${stop.time}-${i}`} className={i === now ? "day-stop day-stop--now" : i < now ? "day-stop day-stop--past" : "day-stop"} aria-current={i === now ? "time" : undefined}>
            <span className="day-time num">{at === null ? stop.time : clockWords(Math.floor(at / 60), at % 60)}</span>
            <span className="day-what">
              {passage(typeset(stop.activity))}
              <span className="day-where">{where(stop.location)}</span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}

export default memo(PersonDay);
