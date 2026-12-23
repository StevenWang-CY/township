/** Everyone who lives here, to find somebody and open their page. */
import { useMemo, useRef, useState, type ReactNode } from "react";
import type { UserProfile } from "../../context/UserProfileContext";
import type { AgentState } from "../../types/messages";
import { matchesResident } from "../../lib/residentSearch";
import AgentCard from "../AgentCard";
import Icon from "../Icon";

interface ResidentsListProps {
  town: string;
  people: AgentState[];
  /** "Away in Montclair", "Moved after talking with Rosa". */
  noteFor: (agent: AgentState) => string | undefined;
  causeFor: (agent: AgentState) => string | undefined;
  profile: UserProfile | null;
  /** The player's own card, or an invitation to make one. */
  lead?: ReactNode;
  onOpen: (agentId: string) => void;
}

export default function ResidentsList({ town, people, noteFor, causeFor, profile, lead, onOpen }: ResidentsListProps) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const looking = query.trim().length > 0;
  const { voices, neighbors } = useMemo(() => {
    const found = people.filter((a) => matchesResident(a, query));
    return { voices: found.filter((a) => a.tier !== "neighbor"), neighbors: found.filter((a) => a.tier === "neighbor") };
  }, [people, query]);
  const found = voices.length + neighbors.length;
  const card = (a: AgentState) => (
    <li key={a.id}>
      <AgentCard
        agent={a} compact note={noteFor(a)} cause={causeFor(a)} onClick={() => onOpen(a.id)}
        met={profile?.metAgents?.includes(a.id)}
      />
    </li>
  );
  return (
    <div className="residents">
      <div className="resident-search">
        <Icon name="search" size={16} />
        <input
          ref={input} type="search" aria-label="Find a resident" placeholder="A name, or what they do"
          value={query} onChange={(e) => setQuery(e.target.value)}
        />
      </div>
      <p className="sr-only" role="status">{looking ? `${found} ${found === 1 ? "resident" : "residents"} found` : ""}</p>
      {!looking && lead}
      <ul className="resident-list">{voices.map(card)}</ul>
      {neighbors.length > 0 && (
        <details className="roster-group" open={looking || open} onToggle={(e) => { if (!looking) setOpen(e.currentTarget.open); }}>
          <summary>
            <span className="roster-group-title">Neighbors</span>
            <span className="where">{neighbors.length} {neighbors.length === 1 ? "person" : "people"} the program made up to fill out the town</span>
            <Icon name="chevron-down" size={14} className="fold-mark" />
          </summary>
          <ul className="resident-list">{neighbors.map(card)}</ul>
        </details>
      )}
      {looking && found === 0 && (
        <div className="resident-search-empty">
          <p className="title title--sm">Nobody like that in {town}</p>
          <p className="where">Try another name, or what they do for a living.</p>
          <button type="button" className="btn" onClick={() => { setQuery(""); input.current?.focus(); }}>Clear search</button>
        </div>
      )}
    </div>
  );
}
