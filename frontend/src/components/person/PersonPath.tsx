/**
 * PersonPath — how somebody got from where they started to where they are.
 *
 * Something to read, not a chart: each change with its day, what the other
 * person actually said, and the sentence they wrote down that night. The
 * thread beside it carries the stance: dotted while undecided, in the
 * option's colour once they lean.
 */
import { memo, useId, useState, type CSSProperties, type ReactNode } from "react";
import { useScenario } from "../../hooks/useScenario";
import { stanceTier } from "../../lib/stance";
import { quoted, typeset } from "../../lib/story/cut";
import Icon from "../Icon";
import Portrait from "../Portrait";
import { heading, knit } from "../town/knit";
import type { NewsTake, When } from "./chronicle";
import { ballotWords, heldTitle, sinceThen, startTitle, turnTitle } from "./narrate";
import type { PersonRecord, Reason, Turn } from "./record";
import { LeftOutNote, spoken } from "./SpeechText";
import type { Names } from "./usePerson";
import { finished, momentWords, opening } from "./words";
import { tongueOf } from "../../lib/story/words";

interface PersonPathProps {
  record: PersonRecord;
  names: Names;
  canVote: boolean;
  /** Go to a moment in the recording; absent in a live town. */
  onGoTo?: (eventIndex: number) => void;
  onOpenPerson?: (agentId: string) => void;
}

function Step({ color, face, children }: { color: string | null; face?: ReactNode; children: ReactNode }) {
  return (
    <li
      className={`path-step${color ? "" : " path-step--undecided"}${face ? " path-step--now" : ""}`}
      style={color ? { "--stance": color } as CSSProperties : undefined}
    >
      {face}
      {children}
    </li>
  );
}

/** The day it happened, which is also the way back to it. */
export function Moment({ when, place, title, onGo }: { when: When; place?: string | null; title: string; onGo?: () => void }) {
  const words = momentWords(when) ?? "Then";
  return (
    <p className="where path-when">
      {onGo ? (
        <button type="button" className="person-link" onClick={onGo} aria-label={`Go to ${words}: ${title}`}>
          <Icon name="play" size={11} />
          {words}
        </button>
      ) : words}
      {place && <span>· {typeset(place)}</span>}
    </p>
  );
}

/** One sentence of a longer thought, and the rest of it for whoever wants it. */
function Thought({ line, whole }: { line: string; whole: string | null }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const more = whole && whole.length > line.length + 40 ? whole : null;
  return (
    <p className="path-thought hung">
      <span id={id} lang={tongueOf(whole ?? line)}>{spoken(quoted(open && more ? more : line))}</span>
      {more && (
        <>
          {" "}
          <button type="button" className="person-link path-more" aria-expanded={open} aria-controls={id} onClick={() => setOpen((v) => !v)}>
            {open ? "less" : "more"}
          </button>
        </>
      )}
    </p>
  );
}

/** What the record says moved them, before what they made of it. */
function ReasonLine({ cause, self, names, onOpenPerson }: { cause: Reason; self: string; names: Names; onOpenPerson?: (id: string) => void }) {
  const who = cause.people[0];
  const name = who ? names(who).short : null;
  const person = who && name && (onOpenPerson
    ? <button type="button" className="person-link" onClick={() => onOpenPerson(who)}>{name}</button>
    : name);
  if (cause.heard) {
    const { text } = cause.heard;
    return (
      <p className="path-heard">
        {cause.overheard ? <>{self} overheard {person} say, </> : <>{person} said, </>}
        <span lang={tongueOf(text)}>{spoken(quoted(text))}</span>
      </p>
    );
  }
  if (cause.kind === "news") {
    return <p className="path-heard">{cause.headline ? <>The news that day: {knit(quoted(cause.headline))}</> : "It was in the news that day."}</p>;
  }
  if (cause.note) return <p className="path-heard">{knit(typeset(cause.note))}</p>;
  if (cause.kind === "word" && person) return <p className="path-heard">Word had come from {person}.</p>;
  if (cause.kind === "talk" && person) return <p className="path-heard">It came after a talk with {person}.</p>;
  return null;
}

function TurnStep({ turn, title, color, self, names, onGoTo, onOpenPerson }: {
  turn: Turn; title: string; color: string | null; self: string; names: Names;
  onGoTo?: (at: number) => void; onOpenPerson?: (id: string) => void;
}) {
  // The talk that did it is the moment worth seeing; the change follows it.
  const at = turn.cause.talk?.at ?? turn.at;
  return (
    <Step color={color}>
      <Moment when={turn.when} place={turn.cause.talk?.place} title={title} onGo={onGoTo && (() => onGoTo(at))} />
      <h4 className="path-title">{heading(title)}</h4>
      <ReasonLine cause={turn.cause} self={self} names={names} onOpenPerson={onOpenPerson} />
      {turn.thought && <Thought line={turn.thought} whole={turn.whole} />}
    </Step>
  );
}

/** What they said once it was over: the last thing on the path. */
function lastWords(record: PersonRecord): NewsTake | null {
  const { ballot, entries } = record;
  if (!ballot) return null;
  return entries.find((e): e is NewsTake => e.kind === "news" && e.at > ballot.at) ?? null;
}

function PersonPath({ record, names, canVote, onGoTo, onOpenPerson }: PersonPathProps) {
  const scen = useScenario();
  const { start, turns, held, latest, ballot } = record;
  if (!start && !ballot) return null;
  const who = names(record.agentId);
  const inkOf = (id: string) => (id === scen.undecidedId ? null : scen.optionColor(id));
  const now = latest?.stance ?? start?.to ?? ballot?.option ?? scen.undecidedId;
  const face = (
    <Portrait
      agentId={record.agentId}
      size={30}
      className="path-face"
      ringColor={inkOf(now) ?? "var(--color-ink-3)"}
      ringTier={stanceTier({ confidence: latest?.confidence ?? 0, undecided: now === scen.undecidedId })}
    />
  );
  const since = ballot ? null : sinceThen(record, who, scen);
  const change = ballot ? null : latest?.dealbreaker ?? null;
  const vote = ballotWords(record, who, canVote, scen);
  const heldOut = held && heldTitle(names(held.cause.people[0]).short, who);
  const after = lastWords(record);

  return (
    <>
      <ol className="person-path">
        {start && <TurnStep turn={start} title={startTitle(start, who, scen)} color={inkOf(start.to)} self={who.short} names={names} onGoTo={turns.length > 0 ? onGoTo : undefined} />}
        {turns.map((turn) => (
          <TurnStep key={turn.at} turn={turn} title={turnTitle(turn, who, scen)} color={inkOf(turn.to)} self={who.short} names={names} onGoTo={onGoTo} onOpenPerson={onOpenPerson} />
        ))}
        {held && heldOut && (
          <Step color={inkOf(now)}>
            <Moment when={held.when} place={held.cause.talk?.place} title={heldOut} onGo={onGoTo && (() => onGoTo(held.at))} />
            <h4 className="path-title">{heading(heldOut)}</h4>
            <ReasonLine cause={held.cause} self={who.short} names={names} onOpenPerson={onOpenPerson} />
          </Step>
        )}
        {(since || change) && (
          <Step color={inkOf(now)} face={face}>
            {since && <p className="path-since">{knit(since)}</p>}
            {change && (
              <>
                <p className="where path-what">{now === scen.undecidedId ? "What would settle it" : "What could still change that"}</p>
                <p className="path-thought hung" lang={tongueOf(change)}>{spoken(quoted(finished(change).text))}</p>
              </>
            )}
          </Step>
        )}
        {ballot && vote && (
          <Step color={inkOf(ballot.option ?? now)} face={after ? undefined : face}>
            <Moment when={ballot.when} title={vote.title} onGo={onGoTo && (() => onGoTo(ballot.at))} />
            <h4 className="path-title">{heading(vote.title)}</h4>
            {vote.line && <p className="path-heard">{knit(vote.line)}</p>}
            {vote.thought && <p className="path-thought hung" lang={tongueOf(vote.thought)}>{spoken(quoted(vote.thought))}</p>}
            {vote.said && <p className="path-heard hung" lang={tongueOf(vote.said)}>{spoken(quoted(vote.said))}</p>}
          </Step>
        )}
        {after && (
          <Step color={inkOf(now)} face={face}>
            <Moment when={after.when} title="The morning after" onGo={onGoTo && (() => onGoTo(after.at))} />
            <h4 className="path-title">The morning after</h4>
            <Thought line={opening(finished(after.text).text)} whole={finished(after.text).text} />
          </Step>
        )}
      </ol>
      <LeftOutNote texts={[start?.whole, ...turns.map((t) => t.whole), change, vote?.thought, vote?.said, after?.text]} />
    </>
  );
}

export default memo(PersonPath);
