/**
 * smallRun — two days in a small town, for tests.
 *
 * A librarian who has not decided, a couple who counts buckets, a generated
 * neighbor, one talk that changes a mind, and a ballot. Real event shapes,
 * short enough to hold in your head.
 */
import type { AgentState, Opinion, SimulationEvent } from "../../../types/messages";

const opinion = (candidate: string, confidence: number, reasoning = "", dealbreaker: string | null = null): Opinion =>
  ({ candidate, confidence, reasoning, top_issues: ["the roof"], dealbreaker }) as Opinion;

const person = (id: string, name: string, over: Partial<AgentState> = {}): AgentState => ({
  id, name, town: "harbor", occupation: "Librarian", location: "Library", current_activity: "idle",
  initials: name[0], color: "", opinion: opinion("undecided", 30), ...over,
});

export const ADA = person("ada", "Ada Lind", {
  tier: "voice",
  top_concerns: ["the roof (it leaks on the children's shelf)", "whether anyone reads the minutes"],
  relationships: { bo: "friend", nia: "acquaintance" },
  idle_thoughts: ["Four buckets now."],
  routine: [
    { time: "08:30", location: "Library", activity: "Opens up and counts the returns" },
    { time: "12:30", location: "Harbor Diner", activity: "Soup" },
    { time: "18:00", location: "Lind house", activity: "Reads what nobody borrowed" },
  ],
});
export const BO = person("bo", "Bo & Lee Marsh", { tier: "voice", occupation: "Carpenter (Bo), nurse (Lee)", relationships: { ada: "friend" }, opinion: opinion("yes", 70) });
export const NIA = person("nia", "Nia Park", { tier: "neighbor", occupation: "Paralegal", opinion: opinion("no", 40) });

export const ROSTER: Record<string, AgentState> = { ada: ADA, bo: BO, nia: NIA };

const round = (round: number, day: number, date: string, beat: string): SimulationEvent =>
  ({ type: "round_started", round, town: "harbor", total_rounds: 4, day, date, beat }) as SimulationEvent;
const clock = (hour: number): SimulationEvent => ({ type: "world_clock_tick", hour, minute: 0, town: "harbor" });
const says = (id: string, text: string, more: object = { conversation_id: "c1" }): SimulationEvent =>
  ({ type: "agent_speech", agent_id: id, agent_name: ROSTER[id].name, town: "harbor", location: "Library", text, sentiment: "neutral", ...more });

export const BUCKETS = "The roof came in on the children's shelf again. Lee put out four buckets, and one of them is ours from home. I told the board in October and I will tell them again.";
export const WROTE = "Bo counted the buckets for me, and I counted them again on my way home. Four. A town that can count to four can fix a roof.";

/** Index of each event worth naming. */
export const AT = { start: 3, talk: 4, turn: 9, surer: 12, ballot: 13, after: 14 } as const;

export const EVENTS: SimulationEvent[] = [
  { type: "simulation_started", agents: Object.values(ROSTER), towns: ["harbor"] },
  round(1, 1, "2027-03-01", "morning"),
  clock(9),
  { type: "opinion_changed", agent_id: "ada", agent_name: ADA.name, town: "harbor", new_opinion: opinion("undecided", 30, "Nobody has told me what a roof costs."), trigger: { kind: "seed" }, influences: [], reason: "Nobody has told me what a roof costs." },
  { type: "conversation_started", conversation: { id: "c1", participants: ["ada", "bo"], participant_names: [ADA.name, BO.name], town: "harbor", location: "Library", topic: "The library roof", summary: "", round: 1, timestamp: "" } },
  says("bo", BUCKETS),
  says("ada", "Four? *(winces)* Nobody told me *four*."),
  { type: "conversation_ended", conversation_id: "c1", summary: "", takeaways: { ada: "Four buckets is not a budget question any more." } },
  round(2, 1, "2027-03-01", "evening"),
  {
    type: "opinion_changed", agent_id: "ada", agent_name: ADA.name, town: "harbor", old_opinion: opinion("undecided", 30),
    new_opinion: opinion("yes", 58, WROTE), trigger: { kind: "conversation", conversation_id: "c1", partner_ids: ["bo"] }, delta_confidence: 28,
    influences: [{ kind: "conversation", ref: "conv:c1", agent_id: "bo", direction: "toward", weight: 0.8, note: "Bo counted four buckets on the children's shelf" }],
    reason: "Bo counted the buckets for me, and I counted them again on my way home.",
  },
  round(3, 2, "2027-03-02", "morning"),
  clock(12),
  {
    type: "opinion_changed", agent_id: "ada", agent_name: ADA.name, town: "harbor", old_opinion: opinion("yes", 58),
    new_opinion: opinion("yes", 74, "Still four.", "If the county pays for it, spend the money on books"), trigger: { kind: "reflection" }, delta_confidence: 16, influences: [], reason: "Still four.",
  },
  { type: "ballot_cast", agent_id: "ada", agent_name: ADA.name, town: "harbor", option: "yes", confidence: 74, reason: "Went with yes", round: 3 },
  { type: "news_reaction", reaction: { agent_id: "ada", agent_name: ADA.name, town: "harbor", headline: "Harbor votes to repair", emotional_response: "hopeful", impact_on_vote: "no_effect", reasoning: "I emptied the buckets myself. Then I put them back, because it takes a while to build a roof." } },
];

export const OPTIONS: Record<string, string> = { yes: "Repair", no: "Replace", undecided: "Undecided" };

/* ── The same town, run by an engine that says more ─────────── */

export const START_OVER = "They patched it in the spring as well. A roof that leaks twice wants replacing.";
export const NOT_MINE = "I shelved returns all day. Nobody asked me.";
const spoke = (id: string, text: string, argument_id: string | null) => says(id, text, { conversation_id: "c2", argument_id });

/** Ada doubts, then holds; Nia cannot vote. Every line names its argument. */
export const NEWER: SimulationEvent[] = [
  ...EVENTS.slice(0, 13),
  {
    type: "conversation_started",
    conversation: {
      id: "c2", participants: ["bo", "nia", "ada"], participant_names: [BO.name, NIA.name, ADA.name], town: "harbor", location: "Harbor Diner",
      topic: "Start over", summary: "", round: 3, timestamp: "", why: { kind: "answer", text: "Bo owed Nia an answer." },
      matter: { issue: "roof", issue_label: "The library roof", label: "Start over", argument_id: "no.start-over" },
    },
  },
  spoke("bo", "The buckets are full. Fix it now.", "yes.fix-it"),
  spoke("nia", "Go on.", null),
  spoke("nia", START_OVER, "no.start-over"),
  { type: "conversation_ended", conversation_id: "c2", summary: "" },
  {
    type: "opinion_changed", agent_id: "ada", agent_name: ADA.name, town: "harbor", old_opinion: opinion("yes", 74), new_opinion: opinion("undecided", 30, "I had not thought of the spring."),
    trigger: { kind: "conversation", conversation_id: "c2", partner_ids: ["nia"] }, reason: "I had not thought of the spring.",
    influences: [
      { kind: "conversation", ref: "conv:c2", agent_id: "nia", direction: "toward", weight: 1, note: "Nia Park: Start over", argument_id: "no.start-over", how: "overheard" },
      { kind: "conversation", ref: "conv:c2", agent_id: "bo", direction: "away", weight: 0.4, note: "Bo & Lee Marsh: Fix it", argument_id: "yes.fix-it", how: "told" },
    ],
  },
  {
    type: "opinion_changed", agent_id: "ada", agent_name: ADA.name, town: "harbor", old_opinion: opinion("undecided", 30), new_opinion: opinion("undecided", 34, "Still thinking."), influences: [], reason: "Still thinking.",
    held_against: { agent_id: "bo", argument_id: "yes.fix-it", note: "Bo & Lee Marsh: Fix it" },
  },
  says("nia", NOT_MINE, { move: "outside" }),
  { type: "round_ended", round: 3, town: "harbor", summary: [], would_have_chosen: { nia: "no" } },
];
