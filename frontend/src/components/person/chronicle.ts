/**
 * chronicle — what has been said and done, by person.
 *
 * The run is one long stream of events for everybody. A page about one
 * resident needs their talks, both sides, whole; what they made of the news;
 * each time they said where they stood. The chronicle reads every event once,
 * in order, and files it under the people it concerns, remembering the index
 * it happened at. Seeking backward costs nothing: ask for everything before
 * an index. It never drops a live run's older talks when the socket's event
 * window moves on.
 */
import { goesOn } from "../../lib/run";
import type { OpinionChangedEvent, SimulationEvent } from "../../types/messages";
import { remains } from "./words";

/** When something happened, in the scenario's own calendar. */
export interface When {
  day: number | null;
  /** "2026-03-30", or null for a recording without a calendar. */
  date: string | null;
  beat: string | null;
  hour: number | null;
  minute: number | null;
}

export interface Line {
  /** Index of the event in the run. */
  at: number;
  agentId: string;
  name: string;
  text: string;
  /** The argument it made ("mejia.gateway"), in runs that keep track. */
  argument: string | null;
}

export interface Talk {
  kind: "talk";
  id: string;
  at: number;
  /** Index of its last event, or null while people are still talking. */
  until: number | null;
  when: When;
  town: string;
  place: string;
  topic: string;
  /** What brought them together: "Raj owed Kanti an answer." */
  why: string | null;
  people: string[];
  names: string[];
  lines: Line[];
  /** What each of them took away, in their own words. */
  kept: Record<string, string>;
}

/** What someone made of a headline. */
export interface NewsTake {
  kind: "news";
  at: number;
  when: When;
  agentId: string;
  headline: string;
  text: string;
}

export type Entry = Talk | NewsTake;

/** A resident saying where they stand, with everything they wrote about it. */
export interface Statement {
  at: number;
  when: When;
  event: OpinionChangedEvent;
}

/** What somebody did on the day, or would have done. */
export interface Ballot {
  at: number;
  when: When;
  /** Null when they could not choose, or did not go. */
  option: string | null;
  /** Their reason, or what they said that day. */
  words: string;
  /** False for somebody who could not vote. */
  cast: boolean;
}

const NOWHEN: When = { day: null, date: null, beat: null, hour: null, minute: null };

/** Entries are filed in order, so "before this index" is a prefix. */
function upTo<T extends { at: number }>(xs: readonly T[] | undefined, before: number): T[] {
  if (!xs) return [];
  let n = xs.length;
  while (n > 0 && xs[n - 1].at >= before) n--;
  return xs.slice(0, n);
}

export class Chronicle {
  /** Goes up whenever a different run starts a new book. */
  edition = 0;
  /** Index of the next event to read. */
  private next = 0;
  private first: SimulationEvent | null = null;
  private runId: string | null = null;
  private now: When = NOWHEN;
  private talks = new Map<string, Talk>();
  private open: Talk[] = [];
  private entries = new Map<string, Entry[]>();
  private statements = new Map<string, Statement[]>();
  private ballots = new Map<string, Ballot>();
  /** Said on the day by people who could not vote. */
  private outside = new Map<string, Omit<Ballot, "option" | "cast">>();
  /** Where each town's present beat began. */
  private beats = new Map<string, number>();
  private marks = new Map<string, number[]>();
  private headlines = new Map<string, string>();

  /** Read whatever is new. `events[0]` is the run's event number `start`. */
  absorb(events: readonly SimulationEvent[], start = 0): this {
    if (start === 0 && events.length > 0 && events[0] !== this.first) {
      this.reset(0);
      this.first = events[0];
    }
    for (let i = Math.max(this.next, start); i < start + events.length; i++) {
      this.read(events[i - start], i);
      this.next = i + 1;
    }
    return this;
  }

  private reset(at: number): void {
    this.edition += 1;
    this.next = at;
    this.now = NOWHEN;
    this.talks.clear();
    this.open = [];
    this.entries.clear();
    this.statements.clear();
    this.ballots.clear();
    this.outside.clear();
    this.beats.clear();
    this.marks.clear();
    this.headlines.clear();
  }

  private mark(agentId: string, at: number): void {
    const known = this.marks.get(agentId);
    if (known) known.push(at);
    else this.marks.set(agentId, [at]);
  }

  private file(agentId: string, entry: Entry): void {
    const known = this.entries.get(agentId);
    if (known) known.push(entry);
    else this.entries.set(agentId, [entry]);
  }

  /** A talk that was broken off, by a run that was stopped or stumbled, never
   *  says that it is over. But nobody talks through two beats on end. */
  private breakOff(at: number, before: number, town?: string): void {
    for (const talk of this.open) {
      if (talk.at >= before || (town && talk.town !== town)) continue;
      talk.until = at;
      for (const id of talk.people) this.mark(id, at);
    }
    this.open = this.open.filter((t) => t.until === null);
  }

  private read(evt: SimulationEvent, at: number): void {
    switch (evt.type) {
      case "simulation_started":
        // A live town that starts over starts a new book.
        if (at > 0 && !goesOn(evt, this.runId)) this.reset(at);
        this.runId = evt.run_id ?? null;
        break;
      case "simulation_ended":
        this.breakOff(at, at);
        break;
      case "round_started":
        if (evt.town) {
          this.breakOff(at, this.beats.get(evt.town) ?? 0, evt.town);
          this.beats.set(evt.town, at);
        }
        this.now = {
          ...this.now,
          day: evt.day ?? null,
          date: evt.date ?? null,
          beat: evt.beat ?? null,
        };
        break;
      case "world_clock_tick":
        this.now = { ...this.now, hour: evt.hour, minute: evt.minute };
        break;
      case "conversation_started": {
        const c = evt.conversation;
        const talk: Talk = {
          kind: "talk", id: c.id, at, until: null, when: this.now, town: c.town, place: c.location,
          // Newer runs name the subject apart from the argument, and may have none.
          topic: c.matter?.issue_label ?? (c.why ? "" : c.topic),
          // That they were both there is on the page already.
          why: c.why && c.why.kind !== "place" ? c.why.text : null,
          people: c.participants, names: c.participant_names, lines: [], kept: {},
        };
        this.talks.set(c.id, talk);
        this.open.push(talk);
        for (const id of c.participants) {
          this.file(id, talk);
          this.mark(id, at);
        }
        break;
      }
      case "agent_speech": {
        if (evt.move === "outside") this.outside.set(evt.agent_id, { at, when: this.now, words: evt.text });
        const talk = evt.conversation_id
          ? this.talks.get(evt.conversation_id)
          : this.placeLine(evt.agent_id, evt.location, evt.text);
        if (!talk) break;
        talk.lines.push({ at, agentId: evt.agent_id, name: evt.agent_name, text: evt.text, argument: evt.argument_id ?? null });
        for (const id of talk.people) this.mark(id, at);
        break;
      }
      case "conversation_ended": {
        const talk = this.talks.get(evt.conversation_id);
        if (!talk) break;
        talk.until = at;
        talk.kept = evt.takeaways ?? {};
        this.open = this.open.filter((t) => t !== talk);
        for (const id of talk.people) this.mark(id, at);
        break;
      }
      case "news_injected":
        if (evt.news_id) this.headlines.set(`news:${evt.news_id}`, evt.headline);
        break;
      case "news_reaction": {
        const r = evt.reaction;
        if (!remains(r.reasoning)) break;
        this.file(r.agent_id, { kind: "news", at, when: this.now, agentId: r.agent_id, headline: r.headline, text: r.reasoning });
        this.mark(r.agent_id, at);
        break;
      }
      case "opinion_changed": {
        const known = this.statements.get(evt.agent_id);
        const statement = { at, when: this.now, event: evt };
        if (known) known.push(statement);
        else this.statements.set(evt.agent_id, [statement]);
        this.mark(evt.agent_id, at);
        break;
      }
      case "ballot_cast":
        this.ballots.set(evt.agent_id, { at, when: this.now, option: evt.option, words: evt.reason, cast: true });
        this.mark(evt.agent_id, at);
        break;
      case "round_ended":
        // No ballot is ever cast for somebody who cannot vote. Newer runs ask
        // them all the same.
        for (const [id, option] of Object.entries(evt.would_have_chosen ?? {})) {
          this.ballots.set(id, { at, when: this.now, words: "", ...this.outside.get(id), option, cast: false });
          this.mark(id, at);
        }
        break;
      default:
        break;
    }
  }

  /** Older recordings do not say which talk a line belongs to. The place
   *  usually settles it; when somebody is in two talks at one table, it is
   *  the one where it is their turn. */
  private placeLine(speaker: string, place: string, text: string): Talk | undefined {
    if (text.startsWith("Re: ")) return undefined; // the same words arrive as a news_reaction
    const theirs = this.open.filter((t) => t.people.includes(speaker)).reverse();
    const here = theirs.filter((t) => t.place === place);
    return here.find((t) => t.people[t.lines.length % t.people.length] === speaker) ?? here[0] ?? theirs[0];
  }

  /** Talks and news a resident was part of, oldest first. A talk still under
   *  way at that index has only the lines spoken so far. */
  entriesOf(agentId: string, before = Infinity): Entry[] {
    return upTo(this.entries.get(agentId), before).map((e) => (e.kind === "talk" ? asOf(e, before) : e));
  }

  statementsOf(agentId: string, before = Infinity): Statement[] {
    return upTo(this.statements.get(agentId), before);
  }

  ballotOf(agentId: string, before = Infinity): Ballot | null {
    const ballot = this.ballots.get(agentId);
    return ballot && ballot.at < before ? ballot : null;
  }

  talk(id: string, before = Infinity): Talk | null {
    const talk = this.talks.get(id);
    return talk && talk.at < before ? asOf(talk, before) : null;
  }

  /** The whole headline behind a citation ("news:aca-subsidies"). */
  headline(ref: string): string | null {
    return this.headlines.get(ref) ?? null;
  }

  /** Changes only when something happens to this person, so a page about
   *  them can sit still while the rest of the town goes on. */
  versionOf(agentId: string, before = Infinity): number {
    const marks = this.marks.get(agentId);
    if (!marks) return 0;
    let lo = 0;
    let hi = marks.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (marks[mid] < before) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  }
}

function asOf(talk: Talk, before: number): Talk {
  if (talk.until !== null && talk.until < before) return talk;
  return { ...talk, until: null, kept: {}, lines: upTo(talk.lines, before) };
}

/** One book per session, like the one socket it is read from. */
const book = new Chronicle();

export function chronicleOf(run: { events: readonly SimulationEvent[]; eventHistoryStart: number }): Chronicle {
  return book.absorb(run.events, run.eventHistoryStart);
}
