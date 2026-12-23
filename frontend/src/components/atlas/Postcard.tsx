/**
 * Postcard — a town, small enough to hold.
 *
 * The view, who this is about, three faces, the last thing that happened, and
 * one way in. The view is the town's own painting under the same sky as the
 * map, so an evening postcard has its lamps on.
 */
import { memo, useState } from "react";
import type { Daylight } from "../../game/town/daylight";
import { useScenario, type ResolvedTownMeta } from "../../hooks/useScenario";
import { appUrl } from "../../lib/assetUrl";
import { stanceTier } from "../../lib/stance";
import { held, named, settled } from "../dashboard/model/lines";
import Portrait from "../Portrait";
import LeanRing from "./LeanRing";
import { leanInWords, type TownMoment } from "./moments";
import Picture from "./Picture";
import { shortTownName } from "./words";

interface PostcardProps {
  meta: ResolvedTownMeta;
  moment: TownMoment;
  light: Daylight;
  onEnter: (id: string) => void;
}

/** The view is cut from the town map at this size (render_postcards.py). */
const VIEW = { w: 224, h: 144 };

function Postcard({ meta, moment, light, onEnter }: PostcardProps) {
  const { optionColor, optionLabel, undecidedId } = useScenario();
  const [noView, setNoView] = useState(false);
  const view = meta.postcardPath && !noView ? appUrl(meta.postcardPath) : null;
  const heading = `postcard-${meta.id}`;
  const told = (text: string) => settled(named(text, moment.faces.map((f) => f.name)));
  return (
    <article className="postcard" aria-labelledby={heading}>
      {view && (
        <Picture
          className="postcard-view"
          src={view}
          src2x={view.replace(/\.png$/, "@2x.png")}
          width={VIEW.w}
          height={VIEW.h}
          light={light}
          onMissing={() => setNoView(true)}
        />
      )}
      <div className="postcard-letter">
        <header>
          <h2 id={heading} className="title">{meta.name}</h2>
          {meta.county && <p className="where">{meta.county}</p>}
        </header>
        {moment.premise && <p className="prose">{told(moment.premise)}</p>}
        {moment.faces.length > 0 && (
          <ul className="postcard-faces">
            {moment.faces.map(({ id, name, stance, confidence }) => (
              <li key={id}>
                <Portrait agentId={id} size={48} ringColor={optionColor(stance)} ringTier={stanceTier({ confidence, undecided: stance === undecidedId })} />
                <span className="postcard-name">{name}</span>
                <span className="where">{optionLabel(stance)}</span>
              </li>
            ))}
          </ul>
        )}
        {moment.residents > 0 && (
          <p className="postcard-lean where">
            <LeanRing lean={moment.lean} colorOf={optionColor} undecidedId={undecidedId} size={20} />
            {/* It may break after a comma, and not between "to" and whom. */}
            <span>{held(leanInWords(moment.lean, undecidedId, optionLabel)).replace(/ to /g, "\u00a0to\u00a0")}.</span>
          </p>
        )}
        {moment.last && (
          <p className="postcard-last">
            {moment.last.when && <span className="where">{moment.last.when}</span>}
            <span className="prose">{told(moment.last.text)}</span>
          </p>
        )}
        <button type="button" className="btn btn--primary" onClick={() => onEnter(meta.id)}>Go to {shortTownName(meta.name)}</button>
      </div>
    </article>
  );
}

export default memo(Postcard);
