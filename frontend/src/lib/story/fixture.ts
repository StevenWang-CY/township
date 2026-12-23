/**
 * fixture — a small recording, put together by hand, for the tests.
 *
 * Harbor and Hill decide whether to mend the pier or plant a park. Ana, Ben
 * and Cat live in Harbor, Dan up on the Hill, and Nia is a generated neighbor.
 * In five days one mind is changed by a talk we can show, one by a talk we
 * cannot, somebody has no vote, and one day nothing happens.
 */
import type { AgentState, InfluenceRef, SimulationEvent } from "../../types/messages";
import type { Package } from "./build.ts";

const resident = (id: string, name: string, town: string, candidate: string, tier: AgentState["tier"] = "voice"): AgentState => ({
  id, name, town, home_town: town, tier, occupation: "", location: "Pier Diner", current_activity: "", initials: "", color: "",
  opinion: { candidate, confidence: 40, reasoning: "", top_issues: [] },
});

export const ROSTER: AgentState[] = [
  resident("ana", "Ana Ruiz", "harbor", "undecided"),
  resident("ben", "Benjamin \"Ben\" Okafor", "harbor", "undecided"),
  resident("cat", "Cat Lindqvist", "harbor", "park"),
  resident("dan", "Dan Moss", "hill", "pier"),
  resident("nia", "Nia Byrd", "harbor", "pier", "neighbor"),
];

/** The influence of one conversation on somebody. */
export const from = (talk: string, agent: string, weight: number, note: string, direction: InfluenceRef["direction"] = "toward"): InfluenceRef =>
  ({ kind: "conversation", ref: `conv:${talk}`, agent_id: agent, direction, weight, note });

export class Tape {
  readonly events: SimulationEvent[] = [{ type: "simulation_started", agents: ROSTER, towns: ["harbor", "hill"] }];
  private round = -1;
  private stance = new Map(ROSTER.map((a) => [a.id, a.opinion]));

  /** A new beat of the day in Harbor: morning, midday or evening. */
  beat(day: number, date: string, beat: string, hour: number): this {
    this.round++;
    this.events.push(
      { type: "round_started", round: this.round, total_rounds: 9, town: "harbor", day, date, beat },
      { type: "world_clock_tick", hour, minute: 0, town: "harbor", day, date },
    );
    return this;
  }

  /** People walking about, so that time has something to pass over. */
  bustle(steps = 6): this {
    for (let i = 0; i < steps; i++) this.move("nia", "harbor", i % 2 ? "Pier Diner" : "Town Park");
    return this;
  }

  move(who: string, town: string, place: string): this {
    this.events.push({ type: "agent_moved", agent_id: who, agent_name: who, town, to_location: place });
    return this;
  }

  talk(id: string, people: string[], place: string, topic: string, lines: Array<[string, string]>): this {
    this.events.push({
      type: "conversation_started",
      conversation: { id, participants: people, participant_names: people, town: "harbor", location: place, topic, summary: "", round: this.round, timestamp: "" },
    });
    for (const [who, text] of lines) {
      this.move("nia", "harbor", "Town Park");
      this.events.push({ type: "agent_speech", agent_id: who, agent_name: who, town: "harbor", text, location: place, sentiment: "neutral", conversation_id: id });
    }
    this.events.push({ type: "conversation_ended", conversation_id: id, summary: "" });
    return this;
  }

  turn(who: string, now: string, confidence: number, reasoning: string, influences: InfluenceRef[] = []): this {
    const old = this.stance.get(who) ?? null;
    const next = { candidate: now, confidence, reasoning, top_issues: [] };
    this.stance.set(who, next);
    this.events.push({ type: "opinion_changed", agent_id: who, agent_name: who, town: "harbor", old_opinion: old, new_opinion: next, influences });
    return this;
  }

  news(id: string, headline: string, reactions: Array<[string, string]>): this {
    this.events.push({ type: "news_injected", headline, description: "", round: this.round, news_id: id, towns: ["harbor"] });
    for (const [who, reasoning] of reactions) {
      this.events.push({
        type: "news_reaction",
        reaction: { agent_id: who, agent_name: who, town: "harbor", headline, emotional_response: "anxious", impact_on_vote: "no_effect", reasoning },
      });
    }
    return this;
  }

  vote(who: string, option: string | null, reason = ""): this {
    this.events.push({ type: "ballot_cast", agent_id: who, agent_name: who, town: "harbor", option, confidence: 60, reason, round: this.round });
    return this;
  }

  count(): this {
    for (const town of ["harbor", "hill", null]) this.events.push({ type: "election_result", town, per_town: {}, district: null, round: this.round });
    return this;
  }
}

export const DECK = "Benjamin, I counted eleven loose boards on that deck this morning. My mother walks it every day with her groceries. The committee has a slideshow about it.";

/** Harbor's days: a Friday to a Tuesday. */
export const harbor = (): Tape => new Tape()
  .beat(1, "2026-05-01", "morning", 8).bustle()
  .talk("boards", ["ana", "ben"], "Pier Diner", "the loose boards", [
    ["ana", DECK],
    ["ben", "Eleven? I only ever counted nine. My boat has been tied to that thing for thirty years and I never once looked down."],
    ["ana", "Then look down tomorrow, Ben. That is all I am asking anybody to do."],
  ])
  .beat(1, "2026-05-01", "evening", 19).bustle()
  .talk("murmur", ["ben", "nia"], "Town Park", "taxes", [
    ["ben", "Honestly, taxes is the thing, and I don't hear a real answer on it from anyone."],
    ["nia", "Look, Mend the Pier is the only one talking straight about taxes."],
  ])
  .turn("ben", "pier", 62, "I looked down this morning. I stopped counting at eleven, same as Ana said.", [
    from("murmur", "nia", 0.7, "nia kept on about taxes", "away"), from("boards", "ana", 0.5, "Ana counted eleven loose boards on the deck"),
  ])
  .bustle(3)
  .beat(2, "2026-05-02", "midday", 12).bustle()
  // Dan is up on the Hill all the while: this one was over the phone.
  .talk("phone", ["ana", "dan"], "Pier Diner", "what a park costs", [
    ["ana", "Dan, tell me honestly what the Hill thinks a park will cost us down here."],
    ["dan", "More than the pier, Ana. They have a man coming from the city to draw it, and he charges by the hour."],
  ])
  .turn("ana", "park", 44, "Dan told me about the man from the city. I want to see what he draws.", [from("phone", "dan", 0.6, "Dan says the city man charges by the hour")])
  .bustle(3)
  .beat(3, "2026-05-03", "morning", 8).bustle()
  .beat(4, "2026-05-04", "early", 7)
  .news("fog", "Fog Closes the Channel for a Third Day", [
    ["cat", "I heard the horn at four in the morning and lay there counting between them. My father did that."],
    ["nia", "This lands close to home — with fog already squeezing us."],
  ])
  .bustle().vote("cat", "park").bustle(3).vote("ben", "pier", "Eleven boards.")
  .beat(4, "2026-05-04", "midday", 12).bustle()
  .talk("ballot", ["cat", "ana"], "Pier Diner", "not having a vote", [
    ["cat", "Six years here and I still can't put a paper in that box. So tell me what you are going to do with yours."],
    ["ana", "I am going to walk down there and look at the boards again first. Then I will know."],
  ])
  .bustle(3).vote("ana", "park", "The drawing.")
  .beat(4, "2026-05-04", "evening", 21).bustle(3).count()
  .beat(5, "2026-05-05", "morning", 8).bustle(2);

export const PACK: Package = {
  id: "riverside",
  options: [{ id: "pier", label: "The Pier", name: "Mend the Pier" }, { id: "park", label: "The Park", name: "Plant a Park" }],
  undecidedId: "undecided",
  towns: [{ id: "harbor", name: "Harbor" }, { id: "hill", name: "Hill" }],
  decisionDay: "2026-05-04",
  marks: { 4: "election" },
  personas: { ana: "You are Ana.", ben: "You are Ben. You can't vote based on fear.", cat: "You are Cat. You came six years ago. You cannot vote.", dan: "You are Dan." },
  commonGround: "",
};
