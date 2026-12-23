/**
 * WhatIf — something reaches town, and people take it home.
 *
 * In the replay this is the news: every headline of the recording can be
 * chosen, and everyone who read it stands there with what they said, word for
 * word, wherever the playhead is. A live town can also be asked about something
 * new, and only there is the page called What if.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useEngine } from "../../../demo/DemoPlayerContext";
import { useScenario } from "../../../hooks/useScenario";
import type { WsState } from "../../../hooks/useWebSocket";
import Colophon from "../Colophon";
import { ACROSS, settled } from "../model/lines";
import { columnName, columnOf, columnShort } from "../model/timeline";
import { PeopleProvider } from "../people";
import { turnTo } from "../turnTo";
import { useColumns } from "../useColumns";
import Ask from "./Ask";
import type { Happening } from "./happenings";
import Imagined from "./Imagined";
import Scene from "./Scene";
import Shelf from "./Shelf";
import { useHappenings } from "./useHappenings";
import { useShownIn } from "./useShownIn";
import "../figures.css";
import "../ledger.css";
import "./whatif.css";

interface WhatIfProps {
  ws: WsState;
  /** The last run of a live town that is not running, read back. */
  past?: WsState | null;
  /** It may have one, and it has not come yet. */
  looking?: boolean;
  /** Who lives there, for as long as no run has introduced them. */
  residents?: WsState["agentRoster"];
}

export default function WhatIf({ ws: live, past = null, looking = false, residents }: WhatIfProps) {
  const ws = past ?? live;
  const roster = residents && Object.keys(ws.agentRoster).length === 0 ? residents : ws.agentRoster;
  const { undecidedId, scenario, townMeta } = useScenario();
  const columns = useColumns(ws);
  const engine = useEngine();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const { list, whole } = useHappenings(undecidedId, past);
  const [text, setText] = useState("");
  const field = useRef<HTMLTextAreaElement>(null);

  const named = params.get("news");
  const [held, hold] = useState<string | null>(null);
  // What is over opens at its first headline and a town that is running at its
  // latest, which stays open once somebody is being listened to, whatever comes in.
  const h = list.find((x) => x.id === (named ?? held)) ?? list[engine || past ? 0 : list.length - 1];
  const next = h && list[list.indexOf(h) + 1];
  const scene = useRef<HTMLDivElement>(null);
  const choose = useCallback((id: string) => {
    // A new page is read from the top.
    if ((scene.current?.getBoundingClientRect().top ?? 0) < 0) turnTo(scene.current);
    setParams((was) => {
      const next = new URLSearchParams(was);
      next.set("news", id);
      return next;
    }, { replace: true });
  }, [setParams]);
  // Whoever asks is taken to where the answers come in.
  const asking = useRef(false);
  const latest = list[list.length - 1];
  useEffect(() => {
    if (!asking.current || !latest?.waiting) return;
    asking.current = false;
    choose(latest.id);
    turnTo(scene.current);
  }, [latest, choose]);
  const use = useCallback((description: string) => {
    setText(description);
    field.current?.focus({ preventScroll: true });
    turnTo(field.current?.form);
  }, []);

  const when = useCallback((x: Happening) => columnShort(columns[columnOf(columns, x)]), [columns]);
  const column = h && columns[columnOf(columns, h)];
  const shown = useShownIn(h, whole);

  const watch = () => {
    if (!engine || !shown) return;
    engine.seekTo(shown.from);
    engine.play();
    navigate(`/town/${shown.town}`);
  };
  const readDay = () => {
    if (!engine || !h) return;
    const days = engine.view.chapters;
    engine.pause();
    engine.seekTo(days[days.findIndex((c) => c.day === h.day) + 1]?.index ?? engine.view.duration);
    navigate("/dashboard");
  };

  return (
    <PeopleProvider roster={roster}>
      <header className="ledger-head ledger-column wi-head">
        <h1 className="title title--lg">{engine ? "The news" : "What if"}</h1>
        <div>
          <p className="lg-section-lede">
            {settled(engine ? "News reaches town, and people take it home and turn it over. These are the headlines of this recording, and what everyone made of them."
              : "Say that something happens. Everyone in town hears it, and tells you what they make of it.", ACROSS)}
          </p>
          {!engine && <Ask text={text} onText={setText} field={field} connected={live.connected} running={live.simulationRunning} onAsk={() => { asking.current = true; }} />}
        </div>
      </header>
      {h && (
        <div className="wi-body ledger-column" ref={scene}>
          <Shelf list={list} chosen={h.id} onChoose={choose} when={when} whole={whole} />
          <Scene key={h.id} happening={h} onListen={hold} when={column ? columnName(column) : ""}>
            <p className="wi-next">
              {next && <button type="button" className="btn" onClick={() => choose(next.id)}>Next headline</button>}
              {shown && <button type="button" className="btn btn--quiet" onClick={watch}>Watch it reach {townMeta(shown.town).short}</button>}
              {engine && column && column.day !== null && <button type="button" className="btn btn--quiet" onClick={readDay}>Read the rest of day {column.ordinal}</button>}
            </p>
          </Scene>
        </div>
      )}
      {!h && (
        <p className="wi-empty ledger-column">
          {engine ? "Opening the recording…" : looking ? "Opening the last run…" : "Nothing has reached town yet."}
        </p>
      )}
      <Imagined scenarioId={scenario.id} onUse={engine ? undefined : use} />
      <Colophon />
    </PeopleProvider>
  );
}
