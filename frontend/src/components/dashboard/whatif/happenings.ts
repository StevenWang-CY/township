/**
 * happenings — each thing that reached town, and how named people took it.
 *
 * Reads a run's events once, in order, and files every reaction and every
 * change of mind that cites a headline under the headline it belongs to. It
 * knows nothing of the playhead: a recording's examples are worth reading
 * before anybody has pressed play. The list is replaced when something is
 * added to it, never written into. Pure module.
 */
import { wentAlong } from "../../../lib/pushes";
import { goesOn } from "../../../lib/run";
import type { NewsReaction, SimulationEvent } from "../../../types/messages";

export interface Take {
  agentId: string;
  town: string;
  /** "angry", "anxious" ... as the record files it. */
  feeling: string;
  /** What it did to their choice: strengthens_current, weakens_current ... */
  effect: string;
  /** What they said, whole. */
  said: string;
  /** Where they stood when it reached them. */
  stance: string;
}

export interface Moved {
  agentId: string;
  from: string;
  to: string;
  /** Their own note on what it had to do with it, if they left one. */
  note: string | null;
}

export interface Happening {
  id: string;
  /** A headline of the run, or something somebody asked of a live town. */
  kind: "news" | "asked";
  headline: string;
  text: string;
  /** Index of the event it arrived with. */
  at: number;
  day: number | null;
  round: number;
  /** Towns it reached; empty for all of them. */
  towns: readonly string[];
  takes: readonly Take[];
  moved: readonly Moved[];
  /** Asked, and still being answered. */
  waiting: boolean;
}

/** The engine's own note on a neighbor: "<headline> → mejia on healthcare". */
const SHORTHAND = / → [\w-]+(?: on [\w-]+)?$/;

export class Reader {
  /** Index of the next event to read. */
  next = 0;
  list: readonly Happening[] = [];
  private stance: Map<string, string>;
  /** Everyone's stance when the last question was put. */
  private asked: Map<string, string>;
  private day: number | null = null;
  private round = 0;
  private runId: string | null = null;

  /** `standing` is where people stood before the first event it will read,
   *  for a run whose beginning is already forgotten. */
  constructor(private readonly undecidedId: string, standing: ReadonlyMap<string, string> = new Map()) {
    this.stance = new Map(standing);
    this.asked = new Map(standing);
  }

  read(event: SimulationEvent, at: number): void {
    this.next = at + 1;
    switch (event.type) {
      case "simulation_started":
        if (goesOn(event, this.runId)) break;
        this.runId = event.run_id ?? null;
        this.list = [];
        this.stance = new Map(event.agents.map((a) => [a.id, a.opinion?.candidate || this.undecidedId]));
        this.day = null;
        break;
      case "round_started":
        this.round = event.round;
        this.day = event.day ?? null;
        break;
      case "news_injected": {
        const id = event.news_id || event.headline;
        const towns = event.towns ?? [];
        // Each town hears it for itself; it is one headline all the same.
        const known = this.last((h) => h.kind === "news" && h.id === id);
        if (known) this.file(known, { towns: [...known.towns, ...towns.filter((t) => !known.towns.includes(t))] });
        else this.add({ id, kind: "news", headline: event.headline, text: event.description, at, towns });
        break;
      }
      case "news_reaction": {
        const about = this.last((h) => h.kind === "news" && h.headline === event.reaction.headline);
        if (about) this.file(about, { takes: [...about.takes, this.take(event.reaction, this.stance)] });
        break;
      }
      case "god_view_injection":
        this.asked = new Map(this.stance);
        this.add({ id: `asked-${at}`, kind: "asked", headline: event.description, text: "", at, towns: [], waiting: true });
        break;
      case "gods_view_result": {
        const takes = event.reactions.map((r) => this.take(r, this.asked));
        const about = this.last((h) => h.waiting);
        if (about) this.file(about, { takes, waiting: false });
        else this.add({ id: `asked-${at}`, kind: "asked", headline: event.prompt, text: "", at, towns: [], takes });
        break;
      }
      case "opinion_changed": {
        const from = event.old_opinion?.candidate ?? null;
        const to = event.new_opinion.candidate;
        this.stance.set(event.agent_id, to);
        if (from !== null && from !== to) {
          const about = event.trigger?.kind === "god_view" ? this.last((h) => h.kind === "asked") : undefined;
          if (about) this.move(about, { agentId: event.agent_id, from, to, note: null });
          for (const cause of event.influences ?? []) {
            if (cause.kind !== "news") continue;
            const cited = this.last((h) => h.kind === "news" && h.id === cause.ref.replace(/^news:/, ""));
            const note = cause.note && !SHORTHAND.test(cause.note) ? cause.note : null;
            // The engine files pushes that failed as well; those moved nobody.
            if (cited && (note || wentAlong(cause, to === this.undecidedId))) this.move(cited, { agentId: event.agent_id, from, to, note });
          }
        }
        break;
      }
      default:
        break;
    }
  }

  private last(test: (h: Happening) => boolean): Happening | undefined {
    return [...this.list].reverse().find(test);
  }

  private add(h: Pick<Happening, "id" | "kind" | "headline" | "text" | "at" | "towns"> & Partial<Happening>): void {
    this.list = [...this.list, { day: this.day, round: this.round, takes: [], moved: [], waiting: false, ...h }];
  }

  private file(about: Happening, patch: Partial<Happening>): void {
    this.list = this.list.map((h) => (h === about ? { ...h, ...patch } : h));
  }

  private move(about: Happening, move: Moved): void {
    if (!about.moved.some((m) => m.agentId === move.agentId)) this.file(about, { moved: [...about.moved, move] });
  }

  private take(r: NewsReaction, stance: ReadonlyMap<string, string>): Take {
    return {
      agentId: r.agent_id, town: r.town, feeling: r.emotional_response, effect: r.impact_on_vote,
      said: r.reasoning?.trim() ?? "", stance: stance.get(r.agent_id) ?? this.undecidedId,
    };
  }
}

/** The order feelings are shown in: the strongest first, indifference last. */
const FEELINGS = ["angry", "anxious", "hopeful", "confused", "indifferent"];

export interface Group { feeling: string; takes: Take[] }

export function byFeeling(takes: readonly Take[]): Group[] {
  const groups = new Map<string, Take[]>();
  for (const t of takes) groups.set(t.feeling, [...(groups.get(t.feeling) ?? []), t]);
  const rank = (feeling: string) => {
    const i = FEELINGS.indexOf(feeling);
    return i < 0 ? FEELINGS.length : i;
  };
  return [...groups].map(([feeling, list]) => ({ feeling, takes: list })).sort((a, b) => rank(a.feeling) - rank(b.feeling));
}

/** Who to hear first: somebody it moved, then whoever it shook, then the one
 *  with the most to say. Which way they went counts for nothing. */
export function firstToHear(h: Pick<Happening, "takes" | "moved">): string | null {
  const moved = new Set(h.moved.map((m) => m.agentId));
  const weigh = (t: Take) => (moved.has(t.agentId) ? 4 : 0) + (t.effect === "changes_mind" ? 3 : t.effect === "weakens_current" ? 2 : 0) + Math.min(1, t.said.length / 900);
  return [...h.takes].sort((a, b) => weigh(b) - weigh(a))[0]?.agentId ?? null;
}
