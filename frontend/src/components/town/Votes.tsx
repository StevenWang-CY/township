/** How a town voted, as the people who did. Whoever did not vote is here
 *  too: they live in this town as much as anybody. */
import { useMemo } from "react";
import { usePlayback } from "../../demo/DemoPlayerContext";
import type { EngineView } from "../../demo/engine";
import { useScenario } from "../../hooks/useScenario";
import type { WsState } from "../../hooks/useWebSocket";
import { list } from "../../lib/story/words";
import type { AgentState } from "../../types/messages";
import { inOne } from "../dashboard/model/lines";
import { Face, Stance } from "./bits";

const NOBODY: readonly string[] = [];
const cannotVoteOf = (v: EngineView) => v.cannotVote;

/** A recording made before runs knew who could vote counted everyone. The
 *  numbers stay as recorded, and this says whose are in them. */
export function Miscounted({ among, ballots, nameOf }: { among: ReadonlyArray<{ id: string }>; ballots: WsState["ballots"]; nameOf: (id: string) => string }) {
  const ids = usePlayback(cannotVoteOf, NOBODY).filter((id) => ballots[id]?.option && among.some((a) => a.id === id));
  if (ids.length === 0) return null;
  return <p className="where votes-note">The recording counted {ids.length === 1 ? "a ballot" : "ballots"} from {list(ids.map(nameOf).map(inOne))}, who had none to cast.</p>;
}

export interface VotesProps {
  people: AgentState[];
  /** Ballots by resident; without any, where everyone stood at the end. */
  ballots: WsState["ballots"];
  nameOf: (agent: AgentState) => string;
  size?: number;
}

export default function Votes({ people, ballots, nameOf, size = 30 }: VotesProps) {
  const { optionIds, undecidedId } = useScenario();
  const counted = Object.keys(ballots).length > 0;
  const { sides, apart } = useMemo(() => {
    const by = new Map<string, AgentState[]>(optionIds.map((id) => [id, []]));
    const stayed: AgentState[] = [];
    const outside: AgentState[] = [];
    for (const a of people) {
      const choice = counted ? ballots[a.id]?.option : a.opinion?.candidate;
      if (a.can_vote === false) outside.push(a);
      else ((choice && choice !== undecidedId ? by.get(choice) : undefined) ?? stayed).push(a);
    }
    return {
      sides: [...by].filter(([, who]) => who.length > 0).sort(([, a], [, b]) => b.length - a.length),
      apart: ([[counted ? "did not vote" : "never decided", stayed], ["could not vote", outside]] as const).filter(([, who]) => who.length > 0),
    };
  }, [people, ballots, counted, optionIds, undecidedId]);

  const row = (who: AgentState[]) => (
    <span className="vote-faces" role="img" aria-label={who.map(nameOf).join(", ")}>
      {who.map((a) => <span key={a.id} title={nameOf(a)}><Face id={a.id} size={size} /></span>)}
    </span>
  );
  const byId = (id: string) => { const a = people.find((x) => x.id === id); return a ? nameOf(a) : id; };
  return (
    <>
      <dl className="votes">
        {sides.map(([id, who]) => (
          <div key={id}>
            <dt><b className="num">{who.length}</b> <Stance id={id} /></dt>
            <dd>{row(who)}</dd>
          </div>
        ))}
        {apart.map(([what, who]) => (
          <div key={what} className="votes-apart">
            <dt><b className="num">{who.length}</b> <span>{what}</span></dt>
            <dd>{row(who)}</dd>
          </div>
        ))}
      </dl>
      {counted && <Miscounted among={people} ballots={ballots} nameOf={byId} />}
    </>
  );
}
