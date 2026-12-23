/**
 * PersonPeople — who they know, and what has passed between them.
 *
 * The ties the persona was written with, the ones that mattered first. Each
 * row leads to that person's own page.
 */
import { memo } from "react";
import { useScenario } from "../../hooks/useScenario";
import { capital } from "../../lib/story/words";
import Portrait from "../Portrait";
import type { PersonRecord } from "./record";
import type { Names } from "./usePerson";
import { tieWords, type Tie } from "./ties";
import { times } from "./words";

const SHOWN = 5;

interface PersonPeopleProps {
  ties: readonly Tie[];
  record: PersonRecord;
  names: Names;
  onOpenPerson?: (agentId: string) => void;
}

function PersonPeople({ ties, record, names, onOpenPerson }: PersonPeopleProps) {
  const { optionLabel, undecidedId } = useScenario();
  const self = names(record.agentId).short;
  // The last change each of them is cited for.
  const moved = new Map(record.turns.flatMap((t) => t.cause.people.map((id) => [id, t.to] as const)));
  const known = [...ties];
  // Someone who changed their mind belongs here, written tie or not.
  for (const id of moved.keys()) if (!known.some((t) => t.id === id)) known.push({ id, kind: "" });
  const rows = known
    .sort((a, b) => Number(moved.has(b.id)) - Number(moved.has(a.id)) || (record.talked[b.id] ?? 0) - (record.talked[a.id] ?? 0))
    .slice(0, SHOWN);
  return (
    <ul className="person-people">
      {rows.map(({ id, kind }) => {
        const talked = record.talked[id] ?? 0;
        const to = moved.get(id);
        const facts = [
          kind ? tieWords(kind) : null,
          talked > 0 ? `talked ${times(talked)}` : null,
        ].filter(Boolean).join(", ");
        const body = (
          <>
            <Portrait agentId={id} size={40} />
            <span className="people-words">
              <span className="people-name">{names(id).full}</span>
              {facts && <span className="where">{capital(facts)}</span>}
              {to && <span className="people-moved">{to === undecidedId ? `Gave ${self} doubts` : `Moved ${self} toward ${optionLabel(to)}`}</span>}
            </span>
          </>
        );
        return (
          <li key={id}>
            {onOpenPerson
              ? <button type="button" className="people-row" onClick={() => onOpenPerson(id)}>{body}</button>
              : <div className="people-row">{body}</div>}
          </li>
        );
      })}
    </ul>
  );
}

export default memo(PersonPeople);
