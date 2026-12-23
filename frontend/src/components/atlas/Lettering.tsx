/**
 * Lettering — a town's name as the mapmaker writes it: the ring that marks
 * it, the name, and in smaller letters whoever is talking there and about
 * what. The same on the map and on the page that opens when you travel.
 */
import type { Ref } from "react";
import { useScenario } from "../../hooks/useScenario";
import LeanRing from "./LeanRing";
import type { TownMoment } from "./moments";

interface LetteringProps {
  name: string;
  moment: TownMoment;
  /** The ring stands for the town on a map; a title page has no use for one. */
  ring?: boolean;
  ref?: Ref<HTMLSpanElement>;
}

export default function Lettering({ name, moment, ring = true, ref }: LetteringProps) {
  const { optionColor, undecidedId } = useScenario();
  const { now } = moment;
  return (
    <span ref={ref} className="atlas-lettering">
      <span className="atlas-name">
        {ring && <LeanRing lean={moment.lean} colorOf={optionColor} undecidedId={undecidedId} live={moment.live} />}
        <span>{name}</span>
      </span>
      {now?.who && <span className="atlas-who">{now.who}</span>}
      {now && <span className="atlas-what">{now.what}</span>}
    </span>
  );
}
