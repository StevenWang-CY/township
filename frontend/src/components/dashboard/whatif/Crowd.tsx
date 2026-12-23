/** Crowd — everyone it reached, standing with whoever felt the same way. */
import { memo, useMemo, useRef, type KeyboardEvent } from "react";
import { useScenario } from "../../../hooks/useScenario";
import { figureSize, Standee } from "../people";
import { usePeople } from "../usePeople";
import { useWidth } from "../useWidth";
import type { Group } from "./happenings";
import { standTogether } from "./stand";

interface CrowdProps {
  groups: readonly Group[];
  /** Whoever is speaking. */
  speaking: string | null;
  onAsk: (id: string) => void;
}

/** Room for a name: over the heads of the back rows, at the feet of the front. */
const TAG = 22;

function Crowd({ groups, speaking, onAsk }: CrowdProps) {
  const { person } = usePeople();
  const { optionLabel } = useScenario();
  const [box, width] = useWidth<HTMLDivElement>(820);
  const buttons = useRef(new Map<string, HTMLButtonElement>());
  const order = useMemo(() => groups.flatMap((g) => g.takes.map((t) => t.agentId)), [groups]);
  const body = figureSize();
  const pitch = Math.round(body.width * 0.98);
  const depth = Math.max(24, Math.round(body.height * 0.42));

  const onKeyDown = (e: KeyboardEvent) => {
    const by = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    const at = Math.max(0, order.indexOf(speaking ?? ""));
    const to = e.key === "Home" ? 0 : e.key === "End" ? order.length - 1 : by === undefined ? null : (at + by + order.length) % order.length;
    if (to === null) return;
    e.preventDefault();
    e.stopPropagation();
    onAsk(order[to]);
    buttons.current.get(order[to])?.focus();
  };

  return (
    <div className="wi-crowd" role="radiogroup" aria-label="Whose words to read" ref={box}>
      {groups.map((g) => {
        const stand = standTogether(g.takes.length, Math.max(1, Math.floor(width / pitch) - 1), pitch, depth);
        const top = stand.rows > 1 ? TAG : 0;
        const front = (stand.rows - 1) * depth;
        return (
          <div key={g.feeling} className="wi-group">
            <div className="wi-group-people" style={{ width: stand.width, height: top + front + body.height + TAG }}>
              {g.takes.map((t, i) => {
                const p = person(t.agentId);
                return (
                  <button
                    key={t.agentId}
                    type="button"
                    role="radio"
                    aria-checked={t.agentId === speaking}
                    tabIndex={t.agentId === (speaking ?? order[0]) ? 0 : -1}
                    ref={(el) => { if (el) buttons.current.set(t.agentId, el); else buttons.current.delete(t.agentId); }}
                    className={stand.places[i].y === front ? "wi-person wi-person--front" : "wi-person"}
                    aria-label={`${p?.name ?? t.agentId}, ${t.feeling}, ${optionLabel(t.stance)} at the time`}
                    style={{ left: stand.places[i].x, top: top + stand.places[i].y, width: pitch, animationDelay: `${Math.min(i * 22, 500)}ms` }}
                    onClick={() => onAsk(t.agentId)}
                    onKeyDown={onKeyDown}
                  >
                    <Standee id={t.agentId} stance={t.stance} />
                    <span className="wi-person-name">{p?.called}</span>
                  </button>
                );
              })}
            </div>
            <p className="wi-group-name"><b className="num">{g.takes.length}</b> {g.feeling}</p>
          </div>
        );
      })}
    </div>
  );
}

export default memo(Crowd);
