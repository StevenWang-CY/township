/**
 * TitlePage — the cover, before the first page is turned.
 *
 * Where this is, who it is about, and what they have to decide, with the
 * people themselves standing there and the town behind them just before it
 * wakes. The other towns' covers are a signpost away. It turns by itself after
 * about as long as it takes to read, unless somebody has a hand on it, or
 * prefers that nothing move. A cover is set once: until its story is here
 * there is only the mark, talking.
 */
import { useEffect, useState, type PointerEvent } from "react";
import { useWs } from "../../context/WebSocketContext";
import { useEngine, usePlayback } from "../../demo/DemoPlayerContext";
import type { EngineView } from "../../demo/engine";
import { useScenario } from "../../hooks/useScenario";
import type { WsState } from "../../hooks/useWebSocket";
import { reducedMotion } from "../../lib/motion";
import { useIsPhone, useMediaQuery } from "../../lib/breakpoints";
import { typeset } from "../../lib/story/cut";
import Mark from "../Mark";
import { Figure } from "../Portrait";
import TownSwitcher from "../TownSwitcher";
import { knit, label } from "./knit";
import type { Names } from "../person/usePerson";
import { tradeWords } from "../person/words";

const coverOf = (v: EngineView) => v.cover;
const lostOf = (v: EngineView) => v.error !== null;
const readyOf = (v: EngineView) => v.ready;
const rosterOf = (s: WsState) => s.agentRoster;

const LOOK_MS = 9000;
/** A stage with no room for people at full height, and one with hardly any. */
const LOW = "(height < 820px)";
const TINY = "(height < 700px) and (width < 768px), (height < 500px)";

/** "about 14 minutes" */
function length(ms: number): string {
  const m = Math.max(1, Math.round(ms / 60_000));
  return `about ${m} ${m === 1 ? "minute" : "minutes"}`;
}

export default function TitlePage({ town, names, standing, soundOffered, onBegin }: {
  town: string;
  names: Names;
  /** The town behind it has been drawn. */
  standing: boolean;
  /** Sound has to be asked for: offer it with the first press. */
  soundOffered: boolean;
  onBegin: (withSound: boolean) => void;
}) {
  const scen = useScenario();
  const engine = useEngine();
  const cover = usePlayback(coverOf, null);
  const lost = usePlayback(lostOf, true);
  const ready = usePlayback(readyOf, false);
  const roster = useWs(rosterOf);
  const phone = useIsPhone();
  const low = useMediaQuery(LOW);
  const tiny = useMediaQuery(TINY);
  const [held, setHeld] = useState(false);
  const [first] = useState(town);
  // Its story has come, or will not.
  const set = cover?.town === town || lost;
  const meta = scen.townMeta(town);
  const fits = cover?.town === town ? cover.story : null;
  const still = reducedMotion();
  const counting = ready && set && standing && !held && !still;

  useEffect(() => {
    if (!counting) return;
    const timer = window.setTimeout(() => onBegin(false), LOOK_MS);
    return () => window.clearTimeout(timer);
    // Another town's cover is looked at for as long as the first.
  }, [counting, onBegin, town]);

  const leads = (fits?.leads ?? Object.values(roster).filter((a) => a.town === town && a.tier !== "neighbor").map((a) => a.id)).slice(0, phone || tiny ? 4 : 6);
  const premise = fits?.premise ?? scen.question;
  const minutes = fits ? length(fits.ms) : engine?.view.ms ? length(engine.view.ms) : null;
  const days = fits?.days.length ?? 0;
  const hand = {
    onPointerEnter: (e: PointerEvent) => { if (e.pointerType === "mouse") setHeld(true); },
    onPointerLeave: () => setHeld(false),
    onFocus: () => setHeld(true),
    onBlur: () => setHeld(false),
  };

  if (!set) {
    return (
      <div className={`title-page title-page--blank${town === first ? "" : " title-page--turning"}`} role="status">
        <div className="route-loading"><Mark height={44} talking />Opening the page…</div>
      </div>
    );
  }

  return (
    <section className="title-page" aria-label={`${meta.name}: how this begins`}>
      <div className="title-page-text">
        <p className="title-page-town">{meta.name}</p>
        <p className="title-page-premise">{knit(typeset(premise))}</p>
      </div>
      {leads.length > 0 && (
        <ul className="title-page-cast" aria-label="Who this is about">
          {leads.map((id) => (
            <li key={id}>
              <Figure look={scen.cast.lookOf(id)} scale={tiny ? 2 : phone || low ? 3 : 4} seed={id} />
              <strong>{names(id).short}</strong>
              <span>{label(tradeWords(roster[id]?.occupation ?? ""))}</span>
            </li>
          ))}
        </ul>
      )}
      <div className="title-page-begin" {...hand}>
        <button key={town} type="button" className="btn btn--primary btn--begin" data-counting={counting || undefined} disabled={!ready} onClick={() => onBegin(false)}>
          <span>Begin</span>
        </button>
        {soundOffered && <button type="button" className="btn btn--quiet" disabled={!ready} onClick={() => onBegin(true)}>Begin with sound</button>}
      </div>
      <div className="title-page-foot" {...hand}>
        {minutes && <p className="where">{days > 1 ? `${days} days in ${minutes}` : `A day in ${minutes}`}. Everyone here is an AI character.</p>}
        {scen.scenario.towns.length > 1 && <div className="title-page-towns"><span>Or start in</span><TownSwitcher current={town} /></div>}
      </div>
    </section>
  );
}
