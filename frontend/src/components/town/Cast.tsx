/**
 * Cast — who this is about, before anything has happened.
 *
 * The first page of a town's story: the faces to look for in the street, what
 * each of them does, and where they stand as it opens. Press one to meet them.
 */
import { useWs } from "../../context/WebSocketContext";
import type { WsState } from "../../hooks/useWebSocket";
import type { AgentState } from "../../types/messages";
import type { Names } from "../person/usePerson";
import { tradeWords } from "../person/words";
import { Face, Stance } from "./bits";
import { label, whole } from "./knit";

const MOST = 6;
const rosterOf = (s: WsState) => s.agentRoster;

export default function Cast({ leads, people, names, onOpenPerson }: {
  /** Who the story follows. Without one, everybody with a voice of their own. */
  leads: string[] | undefined;
  people: AgentState[];
  names: Names;
  onOpenPerson: (agentId: string) => void;
}) {
  const roster = useWs(rosterOf);
  const here = new Map(people.map((p) => [p.id, p]));
  const ids = (leads ?? people.filter((p) => p.tier !== "neighbor").map((p) => p.id)).slice(0, MOST);
  if (ids.length === 0) return null;
  return (
    <section className="cast" aria-label="Who this is about">
      <h3 className="story-when">Who this is about</h3>
      <ul className="rows">
        {ids.map((id) => {
          const stance = (here.get(id) ?? roster[id])?.opinion?.candidate;
          return (
            <li key={id}>
              <button type="button" className="row" onClick={() => onOpenPerson(id)}>
                <span className="row-faces"><Face id={id} option={stance} size={34} /></span>
                <span className="row-text">
                  <span className="row-title">{whole(names(id).full)}</span>
                  <span className="where">{label(tradeWords(roster[id]?.occupation ?? here.get(id)?.occupation ?? ""))}</span>
                </span>
                {stance && <Stance id={stance} />}
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
