/**
 * LandmarkCard — looking in at a door.
 *
 * Who is inside, standing there as themselves, and what has been said in the
 * room. Anyone inside can be talked to. The town goes on behind the card and
 * the visitor can walk away from it, so it takes the focus but not the keys.
 */
import { useEffect, useMemo, useRef } from "react";
import { useScenario } from "../hooks/useScenario";
import { cutLine, quoted, typeset } from "../lib/story/cut";
import { displayNames } from "../lib/story/names";
import { isStock } from "../lib/story/stock";
import { Count } from "../lib/story/words";
import type { AgentState } from "../types/messages";
import Icon from "./Icon";
import { finished } from "./person/words";
import { passage } from "./town/knit";
import { Figure } from "./Portrait";

interface SaidHere {
  agent_id: string;
  agent_name: string;
  text: string;
}

interface LandmarkCardProps {
  name: string;
  /** Residents inside right now. */
  residents: AgentState[];
  /** What was said here lately, oldest first. */
  lines: SaidHere[];
  onClose: () => void;
  onTalk?: (agentId: string) => void;
}

const QUOTES = 3;
const QUOTE_MAX = 150;

interface Quote { agentId: string; name: string; text: string }

/** The last things worth hearing, a sentence each and one to a person. The
 *  engine's own filler is not somebody's words. */
function overheard(lines: readonly SaidHere[]): Quote[] {
  const out: Quote[] = [];
  for (let i = lines.length - 1; i >= 0 && out.length < QUOTES; i--) {
    const { agent_id, agent_name, text } = lines[i];
    if (isStock(text) || out.some((q) => q.agentId === agent_id)) continue;
    const said = cutLine(finished(text).text, { max: QUOTE_MAX })?.pages.join(" ");
    if (said) out.push({ agentId: agent_id, name: agent_name, text: said });
  }
  return out;
}

export default function LandmarkCard({ name, residents, lines, onClose, onTalk }: LandmarkCardProps) {
  const { cast } = useScenario();
  const card = useRef<HTMLDivElement>(null);
  const quotes = useMemo(() => overheard(lines), [lines]);
  const called = useMemo(() => displayNames([
    ...residents,
    ...quotes.filter((q) => !residents.some((a) => a.id === q.agentId)).map((q) => ({ id: q.agentId, name: q.name, town: "" })),
  ]), [residents, quotes]);

  // The card itself, not a button on it: arrow keys still walk away.
  useEffect(() => { card.current?.focus({ preventScroll: true }); }, []);

  // A couple is one resident and two people.
  const inside = residents.reduce((n, a) => n + (called[a.id].plural ? 2 : 1), 0);
  return (
    <div ref={card} className="place-card sheet sheet--float" role="dialog" aria-labelledby="place-name" tabIndex={-1}>
      <header className="place-head">
        <h2 id="place-name" className="title title--sm">{typeset(name)}</h2>
        <p className="where">{inside === 0 ? "Nobody is here right now." : inside === 1 ? "One person is here." : `${Count(inside)} people are here.`}</p>
        <button type="button" className="btn btn--quiet btn--icon" onClick={onClose} aria-label={`Close ${name}`}><Icon name="close" /></button>
      </header>

      {inside > 0 && (
        <ul className="place-people">
          {residents.map((a) => {
            const who = called[a.id].short;
            const mate = cast.partnerOf(a.id);
            const body = (
              <>
                <span className="place-body">
                  <Figure look={cast.lookOf(a.id)} scale={2} seed={a.id} />
                  {mate && <Figure look={mate} scale={2} seed={`${a.id}+`} />}
                </span>
                {who}
              </>
            );
            return (
              <li key={a.id}>
                {onTalk
                  ? <button type="button" className="place-person" onClick={() => onTalk(a.id)}><span className="sr-only">Talk to </span>{body}</button>
                  : <span className="place-person">{body}</span>}
              </li>
            );
          })}
        </ul>
      )}

      {quotes.length > 0 ? (
        <ul className="place-said" aria-label="Said here">
          {quotes.map((q) => (
            <li key={q.agentId}>
              <p className="prose hung">{passage(quoted(q.text))}</p>
              <p className="where">{called[q.agentId].short}</p>
            </li>
          ))}
        </ul>
      ) : <p className="place-quiet">It is quiet here just now.</p>}
    </div>
  );
}
