/**
 * PersonTalks — every conversation they have had, both sides, whole.
 *
 * The town plays excerpts; this is the record. Days open like pages, the
 * latest already open, and a talk is one line until somebody wants to read
 * it: who, where, and what they took away.
 */
import { memo, useId, useState, type ReactNode } from "react";
import { quoted, typeset } from "../../lib/story/cut";
import { capital, list, shortTopic, tongueOf } from "../../lib/story/words";
import Icon from "../Icon";
import Portrait from "../Portrait";
import { knit } from "../town/knit";
import { dayTally } from "./narrate";
import { byDay, type DayOfTalk, type NewsTake, type Talk } from "./record";
import SpeechText, { LeftOutNote, spoken } from "./SpeechText";
import type { Names } from "./usePerson";
import { dayWords, hourWords, isJotting } from "./words";
import type { Entry } from "./chronicle";

interface PersonTalksProps {
  agentId: string;
  entries: readonly Entry[];
  names: Names;
  onGoTo?: (eventIndex: number) => void;
}

/** A row that opens: nothing inside it is built until it does. */
function Fold({ summary, children, startOpen = false, className }: {
  summary: ReactNode; children: () => ReactNode; startOpen?: boolean; className: string;
}) {
  const [open, setOpen] = useState(startOpen);
  const id = useId();
  return (
    <div className={`${className}${open ? ` ${className}--open` : ""}`}>
      <button type="button" className={`${className}-summary`} aria-expanded={open} aria-controls={id} onClick={() => setOpen((v) => !v)}>
        {summary}
        <Icon name="chevron-down" size={14} className="fold-mark" />
      </button>
      <div id={id} hidden={!open}>{open && children()}</div>
    </div>
  );
}

/** Both sides of a talk, in the order they spoke. */
export function Dialogue({ talk, names }: { talk: Pick<Talk, "lines">; names: Names }) {
  return (
    <>
      <ol className="dialogue">
        {talk.lines.map((line) => (
          <li key={line.at} className="dialogue-line">
            <Portrait agentId={line.agentId} size={24} />
            <div>
              <p className="dialogue-name">{names(line.agentId, line.name).short}</p>
              <p className="dialogue-words hung" lang={tongueOf(line.text)}><SpeechText text={line.text} /></p>
            </div>
          </li>
        ))}
      </ol>
      <LeftOutNote texts={talk.lines.map((l) => l.text)} />
    </>
  );
}

function TalkFold({ talk, agentId, names, onGoTo }: { talk: Talk; agentId: string; names: Names; onGoTo?: (at: number) => void }) {
  const others = talk.people.filter((id) => id !== agentId);
  const who = list(others.map((id) => names(id, talk.names[talk.people.indexOf(id)]).short));
  const note = talk.kept[agentId];
  const kept = note && !isJotting(note) ? note : null;
  const now = talk.until === null;
  return (
    <Fold
      className="talk"
      startOpen={now}
      summary={(
        <>
          <Portrait agentId={others[0] ?? agentId} size={32} />
          <span className="talk-head">
            <span className="talk-who">With {who}</span>
            <span className="where">{[now ? "Talking now" : capital(hourWords(talk.when) ?? ""), talk.place && typeset(talk.place)].filter(Boolean).join(" · ")}</span>
            {kept && <span className="talk-kept" lang={tongueOf(kept)}>{spoken(typeset(kept))}</span>}
          </span>
        </>
      )}
    >
      {() => (
        <div className="talk-body">
          {talk.why && <p className="person-quiet">{knit(typeset(talk.why))}</p>}
          {talk.topic && <p className="where">{typeset(capital(shortTopic(talk.topic)))}</p>}
          {talk.lines.length > 0 ? <Dialogue talk={talk} names={names} /> : <p className="person-quiet">Nobody has spoken yet.</p>}
          {onGoTo && !now && (
            <button type="button" className="person-link" onClick={() => onGoTo(talk.at)} aria-label={`Go to the talk with ${who}`}>
              Go to this moment
            </button>
          )}
        </div>
      )}
    </Fold>
  );
}

function NewsFold({ take, onGoTo }: { take: NewsTake; onGoTo?: (at: number) => void }) {
  return (
    <Fold
      className="talk"
      summary={(
        <>
          <span className="talk-mark"><Icon name="news" /></span>
          <span className="talk-head">
            <span className="talk-who">On the news</span>
            <span className="where hung">{knit(quoted(take.headline))}</span>
          </span>
        </>
      )}
    >
      {() => (
        <div className="talk-body">
          <p className="dialogue-words hung" lang={tongueOf(take.text)}><SpeechText text={take.text} /></p>
          <LeftOutNote texts={[take.text]} />
          {onGoTo && (
            <button type="button" className="person-link" onClick={() => onGoTo(take.at)}>Go to this moment</button>
          )}
        </div>
      )}
    </Fold>
  );
}

function Day({ day, latest, ...rest }: { day: DayOfTalk; latest: boolean } & Omit<PersonTalksProps, "entries">) {
  const talks = day.entries.filter((e) => e.kind === "talk").length;
  const title = dayWords(day.when);
  const list = (
    <div className="talk-list">
      {day.entries.map((e) => (e.kind === "talk"
        ? <TalkFold key={`t${e.at}`} talk={e} agentId={rest.agentId} names={rest.names} onGoTo={rest.onGoTo} />
        : <NewsFold key={`n${e.at}`} take={e} onGoTo={rest.onGoTo} />))}
    </div>
  );
  // A recording of a single day has no pages to turn.
  if (!title) return list;
  return (
    <Fold
      className="talk-day"
      startOpen={latest}
      summary={(
        <span className="talk-day-head">
          <span className="talk-day-title">{title}</span>
          <span className="where">{dayTally(talks, day.entries.length - talks)}</span>
        </span>
      )}
    >
      {() => list}
    </Fold>
  );
}

function PersonTalks({ entries, ...rest }: PersonTalksProps) {
  return (
    <div className="person-talks">
      {byDay(entries).map((day, i) => <Day key={day.key} day={day} latest={i === 0} {...rest} />)}
    </div>
  );
}

export default memo(PersonTalks);
