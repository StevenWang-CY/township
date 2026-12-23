/** Said — one person, and everything they said about it. */
import { memo, type CSSProperties } from "react";
import type { Stance } from "../../../game/people/acting";
import { useScenario } from "../../../hooks/useScenario";
import { quoted, typeset } from "../../../lib/story/cut";
import Icon from "../../Icon";
import { LeftOutNote } from "../../person/SpeechText";
import { Figure } from "../../Portrait";
import { settled } from "../model/lines";
import { Answer } from "../people";
import { usePeople } from "../usePeople";
import type { Take } from "./happenings";
import { effectOn } from "./words";
import { tongueOf } from "../../../lib/story/words";

/** How somebody stands when they feel like that. */
const BEARING: Record<string, Stance> = { angry: "stern", anxious: "worry", hopeful: "glad", confused: "think", indifferent: "fold" };

/** Screen pixels to one of theirs. */
const SCALE = 4;

interface SaidProps {
  take: Take;
  /** How many have been heard, them included, and how many there are. */
  place: number;
  of: number;
  onStep: (by: 1 | -1) => void;
}

function Said({ take, place, of, onStep }: SaidProps) {
  const { cast, townMeta, optionColor, undecidedId } = useScenario();
  const { person } = usePeople();
  const p = person(take.agentId);
  // The engine writes in brackets when nobody answered.
  const spoke = take.said !== "" && !/^\(.*\)$/.test(take.said);
  return (
    <div className="wi-said">
      <div className={`lg-standee wi-said-figure${take.stance === undecidedId ? " lg-standee--undecided" : ""}`} style={{ "--stance": optionColor(take.stance), "--texel": `${SCALE}px` } as CSSProperties}>
        <Figure look={cast.lookOf(take.agentId)} scale={SCALE} stance={BEARING[take.feeling] ?? "idle"} seed={take.agentId} />
      </div>
      <div className="wi-said-page">
        <div aria-live="polite">
          <p className="wi-said-who"><b>{p?.name ?? take.agentId}</b>{p && <span>{typeset(p.occupation)}, {townMeta(p.town).short}</span>}</p>
          {spoke ? <blockquote className="wi-said-words" lang={tongueOf(take.said)}>{settled(quoted(take.said))}</blockquote> : <p className="wi-said-words">They had nothing to say.</p>}
          <LeftOutNote texts={[take.said]} />
          <p className="wi-said-effect">
            {take.stance === undecidedId ? "They had not decided at the time." : <>They were for <Answer id={take.stance} /> at the time.</>} <span>{effectOn(take, undecidedId)}</span>
          </p>
        </div>
        {of > 1 && (
          <div className="wi-said-steps">
            <button type="button" className="btn btn--icon" aria-label="The one before" onClick={() => onStep(-1)}><Icon name="previous" size={15} /></button>
            <button type="button" className="btn btn--icon" aria-label="The next one" onClick={() => onStep(1)}><Icon name="next" size={15} /></button>
            <span className="num">{place} of {of}</span>
          </div>
        )}
      </div>
    </div>
  );
}

export default memo(Said);
