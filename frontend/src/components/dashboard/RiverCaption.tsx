/**
 * RiverCaption — the river in words, a day at a time.
 *
 * At rest it is about the last person to change their mind. While somebody
 * reads along the river it says what happened on the day under the line.
 */
import { memo, useMemo } from "react";
import type { MindChange } from "../../lib/selectors";
import { typeset } from "../../lib/story/cut";
import { capital, list } from "../../lib/story/words";
import { count } from "./model/counting";
import { held, inOne, marked, settled } from "./model/lines";
import { changeLine } from "./model/prose";
import { columnName, columnOf, type Column } from "./model/timeline";
import { Answer, Face, Prose } from "./people";
import { usePeople } from "./usePeople";

interface RiverCaptionProps {
  changes: MindChange[];
  columns: Column[];
  headlines: ReadonlyArray<{ round: number; headline: string }>;
  reading: number | null;
  /** Nothing more is coming. */
  over: boolean;
}

const dayName = (c: Column) => held(c.day !== null ? `Day ${c.ordinal}, ${columnName(c)}` : columnName(c));

function RiverCaption({ changes, columns, headlines, reading, over }: RiverCaptionProps) {
  const { lex, person, following } = usePeople();
  const mine = following ? changes.filter((c) => c.agentId === following) : changes;
  const latest = mine[mine.length - 1];
  if (reading !== null && columns[reading]) {
    const c = columns[reading];
    const today = changes.filter((x) => columnOf(columns, x) === reading);
    const news = [...new Set(headlines.filter((h) => c.rounds.includes(h.round)).map((h) => h.headline))];
    return (
      <figcaption className="lg-river-caption">
        <span className="lg-river-caption-when">{dayName(c)}{c.label ? ` · ${typeset(c.label)}` : ""}</span>
        <span>
          {today.length === 0 ? "Nobody changed their mind." : <Moves today={today} />}
          {news.length > 0 && <> In the news: {news.map((h, i) => <span key={h}>{i > 0 && " "}<q className="lg-headline">{settled(marked(typeset(h), i < news.length - 1 ? "," : "."))}</q></span>)}</>}
        </span>
      </figcaption>
    );
  }
  if (!latest) {
    const who = person(following);
    return <figcaption className="lg-river-caption"><span>{over ? `${who ? inOne(who.name) : "Nobody"} ${who ? "did not change" : "changed"} their mind.` : who ? `${inOne(who.name)} ${who.plural ? "have" : "has"} not changed their mind.` : "Nobody has changed their mind yet."}</span></figcaption>;
  }
  const c = columns[columnOf(columns, latest)];
  return (
    <figcaption className="lg-river-caption lg-river-caption--person">
      <Face id={latest.agentId} size={40} stance={latest.to} />
      <span>
        <span className="lg-river-caption-when">{c ? `${dayName(c)} · the latest to change` : "The latest to change"}</span>
        <Prose parts={changeLine(latest, lex)} link={latest.agentId} />
      </span>
    </figcaption>
  );
}

/** "Priya, Vikram and Jen leaned toward Mejia. Tom let go of Hathaway." */
function Moves({ today }: { today: MindChange[] }) {
  const { person, lex } = usePeople();
  const groups = useMemo(() => {
    const out = new Map<string, MindChange[]>();
    for (const c of today) {
      const key = c.to === lex.undecidedId ? `from ${c.from}` : `to ${c.to}`;
      out.set(key, [...(out.get(key) ?? []), c]);
    }
    return [...out.values()].sort((a, b) => b.length - a.length);
  }, [today, lex]);
  return groups.map((g, i) => {
    const names = g.map((c) => person(c.agentId)).sort((a, b) => Number(b?.voice) - Number(a?.voice)).map((p) => inOne(p?.called ?? ""));
    const shown = names.length > 5 ? [...names.slice(0, 4), `${count(names.length - 4)} more`] : names;
    const letGo = g[0].to === lex.undecidedId;
    return <span key={i}>{i > 0 && " "}{capital(list(shown))} {letGo ? "let go of" : "leaned toward"} <Answer id={letGo ? g[0].from : g[0].to} />.</span>;
  });
}

export default memo(RiverCaption);
