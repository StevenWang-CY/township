/**
 * DistrictMap — the atlas, at /map.
 *
 * One spread: the question everyone is turning over, the district as it is at
 * this hour of the replay, and a postcard from whichever town you point at.
 * Everything it says about a town comes from the scenario and the record.
 */
import { useCallback, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { useNavigate } from "react-router-dom";
import { useUserProfile } from "../context/UserProfileContext";
import { useWs } from "../context/WebSocketContext";
import { DEMO_MODE } from "../demo/demoMode";
import { usePlayback } from "../demo/DemoPlayerContext";
import type { EngineView } from "../demo/engine";
import { useScenario } from "../hooks/useScenario";
import type { WsState } from "../hooks/useWebSocket";
import { shallow } from "../lib/store";
import type { TownId } from "../types/messages";
import AtlasMap from "./atlas/AtlasMap";
import { useOverworldAtlas } from "./atlas/overworld";
import Postcard from "./atlas/Postcard";
import PostcardRail from "./atlas/PostcardRail";
import { useLight } from "./atlas/useLight";
import { useMoments, type TownStories } from "./atlas/useMoments";
import { todayWords, voteWords } from "./atlas/when";
import { askedPlainly, choiceWords } from "./atlas/words";
import { useRoster } from "./town/useRoster";

export interface DistrictMapProps {
  /** Each town's cut of the recording, where there is one: its premise, its
   *  leads and its scenes. The one now playing is found without being passed. */
  stories?: TownStories;
  /** Whose postcard lies on top at first; the town being followed otherwise. */
  town?: TownId;
  /** Go to a town, so the caller can play the journey. Navigates by default. */
  onGo?: (town: TownId) => void;
}

const townOf = (view: EngineView) => view.town;
const whenOf = (s: WsState) => ({ calendar: s.calendar, hour: s.worldClock.hour, minute: s.worldClock.minute });

/** How much of the window is taken above the map, by the shell and by the
 *  question, so that the map can fill what is left of it. */
function useAbove() {
  const page = useRef<HTMLDivElement>(null);
  const ask = useRef<HTMLElement>(null);
  const [above, setAbove] = useState(180);
  useLayoutEffect(() => {
    const el = page.current;
    const question = ask.current;
    if (!el || !question) return;
    const measure = () => setAbove(Math.round(
      el.getBoundingClientRect().top + window.scrollY + (el.parentElement?.scrollTop ?? 0) + question.offsetHeight,
    ));
    measure();
    // Its height changes with the window, and once more when the type arrives.
    const observer = new ResizeObserver(measure);
    observer.observe(question);
    return () => observer.disconnect();
  }, []);
  return { page, ask, above };
}

export default function DistrictMap({ stories, town, onGo }: DistrictMapProps) {
  const navigate = useNavigate();
  const { isOnboarded } = useUserProfile();
  const scen = useScenario();
  const followed = usePlayback(townOf, null);
  const { calendar, hour, minute } = useWs(whenOf, shallow);
  const light = useLight();
  const { page, ask, above } = useAbove();
  const [picked, setPicked] = useState<TownId | null>(null);

  const towns = useMemo(() => scen.scenario.towns.map((t) => t.id), [scen.scenario]);
  const atlas = useOverworldAtlas(scen.scenario.id, towns);
  const moments = useMoments(stories, useRoster());
  const chosen = picked ?? [town, followed].find((id) => id && towns.includes(id)) ?? towns[0];

  const enter = useCallback((id: TownId) => {
    if (onGo) onGo(id);
    // The hosted replay has no visitor to introduce: straight into town. The
    // town page can open on its corner of the map, knowing we come from here.
    else navigate(DEMO_MODE || isOnboarded ? `/town/${id}` : `/onboarding?town=${id}`, { state: { from: "map" } });
  }, [onGo, navigate, isOnboarded]);

  const asked = askedPlainly(scen.question);
  const vote = voteWords(calendar?.date, scen.scenario.dates?.decision_day);

  return (
    <div ref={page} className="district-map" style={{ "--above": `${above}px` } as CSSProperties}>
      <header ref={ask} className="atlas-ask">
        <h1>
          {asked.before && <span className="atlas-ask-before">{asked.before} </span>}
          <span className="title">{asked.ask}{asked.choices && <span aria-hidden="true">?</span>}</span>
          {asked.choices && <span className="sr-only"> {asked.choices}</span>}
        </h1>
        {/* The answers are also the key to every ring on the map. */}
        <ul className="atlas-key" aria-label="Key to the rings">
          {scen.scenario.options.map((o) => (
            <li key={o.id} className="stance" style={{ "--stance": scen.optionColor(o.id) } as CSSProperties}>{choiceWords(o.name, scen.optionLabel(o.id), asked.choices)}</li>
          ))}
          <li className="stance stance--undecided">{scen.scenario.undecided.label}</li>
        </ul>
      </header>

      <section className="atlas-spread" aria-label="Map of the towns">
        <AtlasMap status={atlas} moments={moments} light={light} chosen={chosen} onChoose={setPicked} onEnter={enter} />
        <p className="atlas-caption">{todayWords(calendar, { hour, minute })}{vote && `, ${vote}`}</p>
        <p className="atlas-note where">Each ring shows how a town’s residents lean. It glows while something is happening there.</p>
      </section>

      <section className="atlas-cards" aria-label="Postcards">
        <PostcardRail towns={towns} chosen={chosen} onChoose={setPicked}>
          {(id) => <Postcard meta={scen.townMeta(id)} moment={moments[id]} light={light} onEnter={enter} />}
        </PostcardRail>
      </section>
    </div>
  );
}
