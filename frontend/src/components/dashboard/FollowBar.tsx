/** FollowBar — whose page this is, while somebody is being followed. */
import { memo } from "react";
import type { MindChange } from "../../lib/selectors";
import { typeset } from "../../lib/story/cut";
import { useScenario } from "../../hooks/useScenario";
import { Answer, Face } from "./people";
import { usePeople } from "./usePeople";

function FollowBar({ stances, changes }: { stances: Record<string, string>; changes: MindChange[] }) {
  const { townMeta } = useScenario();
  const { person, following, follow } = usePeople();
  const who = person(following);
  if (!who) return null;
  const mine = changes.filter((c) => c.agentId === who.id);
  return (
    <div className="lg-follow-bar" role="status">
      <div className="ledger-column">
        <Face id={who.id} size={36} stance={stances[who.id]} />
        <p>
          <b>{who.name}</b>
          <span className="lg-follow-work">{typeset(who.occupation)}, {townMeta(who.town).short}</span>
        </p>
        <p className="lg-follow-trail">
          <Answer id={mine[0]?.from ?? stances[who.id]} />
          {mine.map((c) => <span key={c.id}> <span className="lg-follow-then">then</span> <Answer id={c.to} /></span>)}
        </p>
        <button type="button" className="btn" onClick={() => follow(null)}>Show everyone</button>
      </div>
    </div>
  );
}

export default memo(FollowBar);
