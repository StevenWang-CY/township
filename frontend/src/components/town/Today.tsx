/**
 * Today — the day's programme, the headlines, and where everyone stands.
 *
 * People before numbers: the town's leanings are its own faces, gathered by
 * what they think.
 */
import { useCallback, useMemo } from "react";
import { useWs } from "../../context/WebSocketContext";
import type { WsState } from "../../hooks/useWebSocket";
import { useScenario } from "../../hooks/useScenario";
import { beatLabel, clockTime, formatDay } from "../../lib/calendar";
import { cameToAVote } from "../../lib/election";
import { shallow } from "../../lib/store";
import { typeset } from "../../lib/story/cut";
import { count, list } from "../../lib/story/words";
import { headlinesIn, heardToday, listenedTo } from "../../lib/townState";
import type { AgentState, RunPlanEntry } from "../../types/messages";
import { clockWords } from "../person/words";
import type { Names } from "../person/usePerson";
import { Face, Stance } from "./bits";
import { heading, passage } from "./knit";
import { programmeWords } from "./programme";

const calendarOf = (s: WsState) => s.calendar;
const planOf = (s: WsState) => s.runPlan;
const roundOf = (s: WsState) => s.currentRound;
const endingOf = (s: WsState) => (s.finalSummary === null ? null : cameToAVote(s.finalSummary) ? "voted" : "stopped");

function clock(text: string | null | undefined): string {
  const at = clockTime(text);
  return at ? clockWords(at.hour, at.minute) : "";
}

const LISTENED = 5;
const LISTENERS = 4;

/** "Carlos, Sofia and two others" */
function some(names: string[]): string {
  const over = names.length - LISTENERS;
  return over > 1 ? list([...names.slice(0, LISTENERS), `${count(over)} others`]) : list(names);
}

interface TodayProps {
  town: string;
  people: AgentState[];
  names: Names;
  onOpenPerson: (id: string) => void;
  /** The threads are up over the town. */
  threads: boolean;
  /** Put them up or away; absent when there is no picture to draw them on. */
  onThreads?: (on: boolean) => void;
}

export default function Today({ town, people, names, onOpenPerson, threads, onThreads }: TodayProps) {
  const scen = useScenario();
  const calendar = useWs(calendarOf);
  const runPlan = useWs(planOf);
  const round = useWs(roundOf);
  const headlines = useWs(useCallback((s: WsState) => headlinesIn(s, town), [town]), shallow);
  const ending = useWs(endingOf);
  const ended = ending !== null;

  const programme = useMemo(() => {
    if (calendar) return runPlan.filter((r) => r.day === calendar.day);
    return runPlan.length > 0 ? runPlan : scen.roundPlan as RunPlanEntry[];
  }, [calendar, runPlan, scen.roundPlan]);
  const at = programme.findIndex((r) => r.round === round);

  // One value per influence, so that nothing re-renders until there is a new one.
  const heard = useWs(useCallback((s: WsState) => heardToday(s).flatMap((h) => [h.from, h.to, h.weight]), []), shallow);
  const listened = useMemo(() => {
    const here = new Set(people.map((a) => a.id));
    const said = [];
    for (let i = 0; i < heard.length; i += 3) {
      const [from, to, weight] = heard.slice(i, i + 3) as [string, string, number];
      if (here.has(from) && here.has(to)) said.push({ from, to, weight });
    }
    return listenedTo(said);
  }, [heard, people]);

  const sides = useMemo(() => {
    const by = new Map<string, AgentState[]>(scen.stanceIds.map((id) => [id, []]));
    for (const a of people) (by.get(a.opinion?.candidate ?? "") ?? by.get(scen.undecidedId))?.push(a);
    return [...by.entries()].filter(([, who]) => who.length > 0);
  }, [people, scen]);

  const stanceOf = useMemo(() => new Map(people.map((a) => [a.id, a.opinion?.candidate])), [people]);

  return (
    <div className="today">
      <section aria-label="The day">
        <h2 className="title title--sm">{calendar ? formatDay(calendar) : ending === "voted" ? "The town has decided" : ended ? "How the day went" : "How the day goes"}</h2>
        {programme.length > 0 && (
          <ol className="programme">
            {programme.map((r, i) => (
              <li key={r.round} aria-current={i === at && !ended ? "step" : undefined} data-done={ending === "voted" || i < at || (ended && i === at) || undefined}>
                <span className="programme-when num">{clock(r.clock) || beatLabel(r.beat)}</span>
                <span className="programme-what">{programmeWords(r)}</span>
              </li>
            ))}
          </ol>
        )}
      </section>

      <section aria-label="Where everyone stands">
        <h3 className="title title--sm">Where everyone stands</h3>
        <ul className="sides">
          {sides.map(([id, who]) => (
            <li key={id}>
              <p className="side-head"><Stance id={id} /><span className="num">{who.length}</span></p>
              <div className="faces">
                {who.map((a) => (
                  <button key={a.id} type="button" onClick={() => onOpenPerson(a.id)} title={names(a.id, a.name).full} aria-label={`${names(a.id, a.name).full}, ${scen.optionLabel(id)}`}>
                    <Face id={a.id} size={26} />
                  </button>
                ))}
              </div>
            </li>
          ))}
        </ul>
      </section>

      {listened.length > 0 && (
        <section aria-label="Who people listened to today">
          <h3 className="title title--sm">Who people listened to today</h3>
          <ul className="listened">
            {listened.slice(0, LISTENED).map(({ id, by }) => (
              <li key={id}>
                <button type="button" className="line-face" onClick={() => onOpenPerson(id)} aria-label={`About ${names(id).full}`}>
                  <Face id={id} option={stanceOf.get(id)} size={34} />
                </button>
                <p className="prose">{some(by.map((b) => names(b).short))} listened to <strong>{names(id).short}</strong>.</p>
              </li>
            ))}
          </ul>
          {onThreads && (
            <button type="button" className="btn" onClick={() => onThreads(!threads)}>
              {threads ? "Put the threads away" : "See the threads across town"}
            </button>
          )}
        </section>
      )}

      {headlines.length > 0 && (
        <section aria-label="In the news">
          <h3 className="title title--sm">In the news</h3>
          <ol className="clippings">
            {[...headlines].reverse().slice(0, 6).map((h) => (
              <li key={`${h.round}:${h.headline}`}>
                <p className="clipping clipping--small">{heading(typeset(h.headline))}</p>
                {h.description && <p className="where">{passage(typeset(h.description))}</p>}
              </li>
            ))}
          </ol>
        </section>
      )}
      {headlines.length === 0 && !ended && <p className="story-quiet prose prose--told">No headline has reached town yet.</p>}
    </div>
  );
}
