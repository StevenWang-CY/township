/**
 * Scene — one thing that reached town: the cutting itself, everybody it
 * reached, what each of them said, and who changed their mind over it.
 */
import { memo, useCallback, useMemo, useState } from "react";
import { useScenario } from "../../../hooks/useScenario";
import { quoted, typeset } from "../../../lib/story/cut";
import { count, Count, list } from "../../../lib/story/words";
import { remains } from "../../person/words";
import { ACROSS, held, settled } from "../model/lines";
import { asHeadline, changeClause } from "../model/prose";
import { Answer, Face, Prose, Who } from "../people";
import { usePeople } from "../usePeople";
import Crowd from "./Crowd";
import { byFeeling, firstToHear, type Happening } from "./happenings";
import Said from "./Said";
import { tookIt } from "./words";

interface SceneProps {
  happening: Happening;
  /** The date or hour, in full. */
  when: string;
  /** Somebody in it was asked what they said. */
  onListen: (id: string) => void;
  /** What people reading it can do next. */
  children?: React.ReactNode;
}

function Scene({ happening: h, when, onListen, children }: SceneProps) {
  const { optionIds, undecidedId, scenario, townMeta } = useScenario();
  const [asked, setAsked] = useState<string | null>(null);
  const listen = useCallback((agentId: string) => {
    setAsked(agentId);
    onListen(h.id);
  }, [h.id, onListen]);
  // Within a feeling, people who stood for the same thing stand together.
  const groups = useMemo(() => {
    const side = (id: string) => (id === undecidedId ? optionIds.length : optionIds.indexOf(id));
    return byFeeling(h.takes).map((g) => ({ ...g, takes: [...g.takes].sort((a, b) => side(a.stance) - side(b.stance)) }));
  }, [h.takes, optionIds, undecidedId]);
  const order = useMemo(() => groups.flatMap((g) => g.takes), [groups]);
  const first = useMemo(() => firstToHear(h), [h]);
  const start = Math.max(0, order.findIndex((t) => t.agentId === first));
  const at = asked === null ? start : order.findIndex((t) => t.agentId === asked);
  const take = order[at];
  const step = useCallback((by: 1 | -1) => listen(order[(at + by + order.length) % order.length].agentId), [listen, order, at]);
  const rings = [...optionIds, undecidedId].filter((id) => h.takes.some((t) => t.stance === id));
  const everywhere = h.towns.length === 0 || h.towns.length === scenario.towns.length;
  const where = everywhere ? "in every town" : `in ${list(h.towns.map((t) => townMeta(t).short))}`;

  return (
    <article className="wi-scene" aria-labelledby="wi-headline">
      <header className="wi-cutting">
        <p className="where">{h.kind === "asked" ? "You asked the residents" : held(`${when}, ${where}`)}</p>
        <h2 id="wi-headline" className={h.text || h.headline.length < 90 ? "title" : "title wi-cutting-long"}>{asHeadline(h.headline)}</h2>
        {h.text && <p className="wi-cutting-text">{settled(typeset(h.text), ACROSS)}</p>}
      </header>
      {h.waiting && <p className="wi-took" role="status">It is reaching people now. {h.moved.length > 0 && `${Count(h.moved.length)} ${h.moved.length === 1 ? "has changed their mind" : "have changed their minds"} already.`}</p>}
      {take && (
        <>
          {/* No line begins with the last two letters of a sentence. */}
          <p className="wi-took">{settled(tookIt(h.takes, groups, undecidedId).replace(" of it.", "\u00a0of\u00a0it."), ACROSS)}</p>
          <Crowd groups={groups} speaking={take.agentId} onAsk={listen} />
          <p className="wi-key">The ring under each of them is where they stood when it reached them: {rings.map((id, i) => <span key={id}>{i > 0 && (i === rings.length - 1 ? " or " : ", ")}<Answer id={id} /></span>)}.</p>
          <Said take={take} place={((at - start + order.length) % order.length) + 1} of={order.length} onStep={step} />
        </>
      )}
      <Aftermath happening={h} />
      {children}
    </article>
  );
}

/** Whoever gave it as a reason when they changed their mind. */
function Aftermath({ happening: { moved, kind } }: { happening: Happening }) {
  const { lex } = usePeople();
  if (moved.length === 0) return null;
  const many = moved.length > 1;
  return (
    <section className="wi-after" aria-labelledby="wi-after-title">
      <h3 id="wi-after-title" className="title title--sm">
        {kind === "asked" ? `It changed ${many ? `${count(moved.length)} minds` : "one mind"}`
          : many ? `${Count(moved.length)} people gave it as a reason for changing their minds` : "One person gave it as a reason for changing their mind"}
      </h3>
      <ul>
        {moved.map((m) => (
          <li key={m.agentId}>
            <Face id={m.agentId} size={36} stance={m.to} />
            <p><Who id={m.agentId} /> <Prose parts={changeClause({ ...m, sure: 100, again: false }, lex)} />. {remains(m.note) && <span className="wi-after-note">{settled(quoted(m.note as string))}</span>}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}

export default memo(Scene);
