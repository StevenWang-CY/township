/**
 * PersonPage — a page about one resident.
 *
 * Shown in the rail beside the town. Who they are, standing there; what is on
 * their mind; and how they came to stand where they stand, in the words that
 * did it. Everything on it is from the scenario package or the run's own
 * record. Props in, callbacks out: the page keeps no opinion about where it
 * is mounted or what "go there" does.
 */
import { useEffect, useMemo, useRef, type CSSProperties } from "react";
import { useScenario } from "../../hooks/useScenario";
import type { Stance } from "../../game/people/acting";
import { fnv1a } from "../../lib/hash";
import { stanceTier } from "../../lib/stance";
import { typeset } from "../../lib/story/cut";
import { capital, list, placePhrase } from "../../lib/story/words";
import type { TownStory } from "../../lib/story/types";
import type { AgentState } from "../../types/messages";
import Icon from "../Icon";
import { heading, label, passage } from "../town/knit";
import { aheadFor } from "./ahead";
import PersonDay from "./PersonDay";
import PersonPath from "./PersonPath";
import PersonPeople from "./PersonPeople";
import PersonPlate from "./PersonPlate";
import PersonTalks from "./PersonTalks";
import { tiesOf } from "./ties";
import { useNames, usePerson, type TownRecord } from "./usePerson";
import { concern, dayWords, stanceWords, workWords } from "./words";
import "./person.css";

export interface PersonPageProps {
  /** The town's state; a whole WsState fits. */
  ws: TownRecord;
  agent: AgentState;
  /** Everyone, by id. Pass the roster: it must keep its identity between events. */
  people: Record<string, AgentState>;
  /** This town's cut of the recording, to say when they are next on stage. */
  story?: TownStory | null;
  following?: boolean;
  onFollow?: (on: boolean) => void;
  /** Land just before this event of the recording. Absent in a live town. */
  onGoTo?: (eventIndex: number) => void;
  /** Start talking to them. Live towns only. */
  onTalk?: () => void;
  onOpenPerson?: (agentId: string) => void;
  onClose?: () => void;
}

/** One private thought a beat, never the same one twice running. */
function thoughtFor(agent: AgentState, day: number | null, hour: number): string | null {
  const thoughts = agent.idle_thoughts ?? [];
  if (thoughts.length === 0) return null;
  const beat = (day ?? 0) * 3 + (hour < 11 ? 0 : hour < 17 ? 1 : 2);
  return thoughts[(fnv1a(agent.id) + beat) % thoughts.length];
}

/** A resident's own story may say they cannot vote. A run carries that with
 *  them; a recording made before it did says so where their ballot would be. */
function mayVote(agent: AgentState, story: TownStory | null | undefined): boolean {
  return agent.can_vote ?? !story?.steps.some((s) => s.kind === "vote" && s.agentId === agent.id && !s.eligible);
}

export default function PersonPage({
  ws, agent, people, story, following = false, onFollow, onGoTo, onTalk, onOpenPerson, onClose,
}: PersonPageProps) {
  const scen = useScenario();
  const names = useNames(people);
  const who = names(agent.id, agent.name);
  const record = usePerson(ws, agent, names);
  const { hour, minute } = ws.worldClock;
  const day = ws.calendar?.day ?? null;

  const opinion = agent.opinion;
  const undecided = !opinion || opinion.candidate === scen.undecidedId;
  const tier = stanceTier({ confidence: opinion?.confidence ?? 0, undecided });
  const color = undecided ? null : scen.optionColor(opinion.candidate);

  const home = agent.home_town ?? agent.town;
  const hereTown = ws.agentTowns[agent.id] ?? agent.town;
  const place = ws.agentPositions[agent.id]?.location || agent.location;
  const last = record.entries[record.entries.length - 1];
  const talking = last?.kind === "talk" && last.until === null ? last : null;
  const lately = record.turns[record.turns.length - 1];
  const justMoved = !!lately && lately.when.day === day && lately.when.beat === (ws.calendar?.beat ?? null) && day !== null;

  const stance: Stance = talking ? "listen"
    : justMoved ? "moved"
    : agent.mood === "negative" ? "worry"
    : agent.mood === "positive" ? "glad"
    : undecided ? "think" : "idle";

  const ties = useMemo(() => tiesOf(agent, people), [agent, people]);
  const concerns = (agent.top_concerns ?? opinion?.top_issues ?? []).map(concern);
  const generated = agent.tier === "neighbor";
  const canVote = mayVote(agent, story);
  const next = onGoTo ? aheadFor(story, agent.id, ws.eventCursor) : null;
  const nextWith = next?.people.map((id) => names(id).short);
  const partners = talking?.people.filter((id) => id !== agent.id).map((id) => names(id).short);

  // From one person to the next: back to the top of the page, and the keyboard
  // comes along when whatever it was on has gone.
  const page = useRef<HTMLElement>(null);
  const shown = useRef<string | null>(null);
  useEffect(() => {
    if (shown.current && shown.current !== agent.id) page.current?.scrollIntoView({ block: "start" });
    shown.current = agent.id;
    if (document.activeElement === document.body) page.current?.focus({ preventScroll: true });
  }, [agent.id]);

  return (
    <article ref={page} className="person-page" aria-labelledby="person-name" tabIndex={-1}>
      <PersonPlate
        agentId={agent.id}
        color={color}
        confidence={opinion?.confidence ?? 0}
        stance={stance}
        hour={hour + minute / 60}
        thought={thoughtFor(agent, day, hour)}
      >
        {onClose && (
          <button type="button" className="btn btn--quiet btn--icon person-close" onClick={onClose} aria-label={`Close ${who.short}’s page`}>
            <Icon name="close" />
          </button>
        )}
      </PersonPlate>

      <header className="person-head">
        <h2 id="person-name" className="title">{typeset(who.full)}</h2>
        <p className="person-work">{label(workWords(agent.occupation))}</p>
        <p className={`stance${undecided ? " stance--undecided" : tier === "certain" || tier === "firm" ? " stance--sure" : ""}`} style={color ? { "--stance": color } as CSSProperties : undefined}>
          {stanceWords(tier, scen.optionLabel(opinion?.candidate))}
        </p>
        <p className="where">
          {talking && partners ? `Talking with ${list(partners)}` : place ? capital(placePhrase(place)) : `Lives in ${scen.townMeta(home).short}`}
          {hereTown !== home ? `, in ${scen.townMeta(hereTown).short} for now` : ""}
        </p>
        {(onFollow || onTalk) && (
          <div className="person-actions">
            {onTalk && <button type="button" className="btn btn--primary" onClick={onTalk}>Talk to {who.short}</button>}
            {onFollow && (
              <button type="button" className={`btn${onTalk ? "" : " btn--primary"}`} aria-pressed={following} onClick={() => onFollow(!following)}>
                {following ? `Following ${who.short}` : `Follow ${who.short}`}
              </button>
            )}
          </div>
        )}
        {generated && <p className="person-note">The program made {who.short} up to fill out the town.</p>}
        {!canVote && <p className="person-note">{who.short} {who.plural ? "live" : "lives"} here but cannot vote.</p>}
      </header>

      {(record.start || record.ballot || next) && (
        <section className="person-section">
          <h3 className="title title--sm">{heading(record.turns.length > 0 ? `How ${who.short} got here` : `Where ${who.short} stands`)}</h3>
          <PersonPath key={agent.id} record={record} names={names} canVote={canVote} onGoTo={onGoTo} onOpenPerson={onOpenPerson} />
          {next && onGoTo && (
            <p className="person-next">
              Next for {who.short}:{" "}
              <span className="person-next-when">
                <button type="button" className="person-link" onClick={() => onGoTo(next.at)}>
                  {dayWords({ day: null, date: next.date, beat: null, hour: null, minute: null }) ?? "later on"}
                </button>
                {nextWith && nextWith.length > 0 && ","}
              </span>
              {nextWith && nextWith.length > 0 && ` with ${list(nextWith)}`}
            </p>
          )}
        </section>
      )}

      {concerns.length > 0 && (
        <section className="person-section">
          <h3 className="title title--sm">{heading(`What worries ${who.short}`)}</h3>
          <ul className="person-worries">
            {concerns.map((c) => (
              <li key={c.what}>{passage(c.what)}{c.why && <span className="worry-why">{passage(c.why)}</span>}</li>
            ))}
          </ul>
        </section>
      )}

      {agent.routine && agent.routine.length > 0 && (
        <section className="person-section">
          <h3 className="title title--sm">{heading(`${who.short}’s day`)}</h3>
          <PersonDay routine={agent.routine} hour={hour} minute={minute} />
        </section>
      )}

      {(ties.length > 0 || record.turns.some((t) => t.cause.people.length > 0)) && (
        <section className="person-section">
          <h3 className="title title--sm">{heading(Object.keys(record.talked).length > 0 ? `Who ${who.short} listens to` : `People ${who.short} knows`)}</h3>
          <PersonPeople ties={ties} record={record} names={names} onOpenPerson={onOpenPerson} />
        </section>
      )}

      <section className="person-section">
        <h3 className="title title--sm">Conversations</h3>
        {record.entries.length > 0
          ? <PersonTalks key={agent.id} agentId={agent.id} entries={record.entries} names={names} onGoTo={onGoTo} />
          : <p className="person-quiet">{who.short} {who.plural ? "have" : "has"} not talked with anyone yet.</p>}
      </section>
    </article>
  );
}
