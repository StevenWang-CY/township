import { describe, expect, it } from "vitest";
import type { SimulationEvent } from "../../types/messages";
import { ROSTER, Tape, harbor } from "./fixture.ts";
import { readRecording, turnsOf } from "./record.ts";

describe("reading a recording", () => {
  const rec = readRecording(harbor().events);

  it("finds the days and where their pages begin to turn", () => {
    expect(rec.days.map((d) => [d.day, d.date])).toEqual([[1, "2026-05-01"], [2, "2026-05-02"], [3, "2026-05-03"], [4, "2026-05-04"], [5, "2026-05-05"]]);
    expect(rec.days[0].at).toBe(0);
    for (const d of rec.days.slice(1)) expect(rec.events[d.at].type).toBe("round_started");
    expect(rec.beats.get("harbor")?.map((b) => b.clock)).toEqual(["08:00", "19:00", "12:00", "08:00", "07:00", "12:00", "21:00", "08:00"]);
  });

  it("knows who was in the room, and who was on the phone", () => {
    expect(rec.talk.get("boards")).toMatchObject({ here: true, stock: false, before: 0, lines: expect.arrayContaining([]) });
    expect(rec.talk.get("phone")?.here).toBe(false);
    expect(rec.talk.get("murmur")?.stock).toBe(true);
  });

  it("remembers where each of them stood when a talk began", () => {
    expect(rec.talk.get("boards")?.stances.ben.option).toBe("undecided");
    expect(rec.talk.get("ballot")?.stances.ana.option).toBe("park");
  });

  it("calls it a change of mind only when a stance moved", () => {
    expect(turnsOf(rec, "harbor").map((s) => [s.agentId, s.was, s.now])).toEqual([["ben", "undecided", "pier"], ["ana", "undecided", "park"]]);
    expect(turnsOf(rec, "hill")).toEqual([]);
  });

  it("gathers what was said about a headline", () => {
    expect(rec.headlines.map((h) => [h.id, h.reactions.length])).toEqual([["fog", 2]]);
  });
});

/** Before lines carried their conversation's id. */
function older(events: SimulationEvent[]): SimulationEvent[] {
  return events.map((e) => (e.type === "agent_speech" ? { ...e, conversation_id: undefined } : e));
}

describe("reading an older recording", () => {
  it("hears who a line is meant for when somebody holds two talks at once", () => {
    const tape = new Tape().beat(1, "2026-05-01", "morning", 8);
    const start = (id: string, people: string[]) => tape.events.push({
      type: "conversation_started",
      conversation: { id, participants: people, participant_names: people, town: "harbor", location: "Pier Diner", topic: "", summary: "", round: 0, timestamp: "" },
    });
    const say = (who: string, text: string) => tape.events.push({ type: "agent_speech", agent_id: who, agent_name: who, town: "harbor", text, location: "Pier Diner" });
    start("one", ["ana", "ben"]);
    start("two", ["cat", "ana"]);
    say("ana", "Ben, have you looked at those boards?");
    say("cat", "Morning, Ana. You look tired.");
    say("ana", "I am tired, Cat. I was up counting.");
    say("ben", "I have not, Ana.");
    say("ana", "Then go and look.");
    const rec = readRecording(older(tape.events));
    const heard = (id: string) => rec.talk.get(id)?.lines.map((l) => { const e = rec.events[l]; return e.type === "agent_speech" ? e.text : ""; });
    expect(heard("one")).toEqual(["Ben, have you looked at those boards?", "I have not, Ana.", "Then go and look."]);
    expect(heard("two")).toEqual(["Morning, Ana. You look tired.", "I am tired, Cat. I was up counting."]);
  });

  it("does not bring a town the news meant for the one next door", () => {
    const events: SimulationEvent[] = [{ type: "simulation_started", agents: ROSTER, towns: ["harbor", "hill"] }];
    const inject = (headline: string): SimulationEvent => ({ type: "news_injected", headline, description: "", round: 1 });
    const react = (town: string, headline: string): SimulationEvent => ({
      type: "news_reaction",
      reaction: { agent_id: town === "harbor" ? "ana" : "dan", agent_name: "", town, headline, emotional_response: "anxious", impact_on_vote: "no_effect", reasoning: "Well." },
    });
    events.push({ type: "round_started", round: 1, total_rounds: 2, town: "harbor" }, { type: "round_started", round: 1, total_rounds: 2, town: "hill" });
    events.push(inject("Fog"), react("harbor", "Fog"), inject("Snow"), react("hill", "Snow"));
    events.push({ type: "round_ended", round: 1, town: "harbor", summary: [] }, { type: "round_ended", round: 1, town: "hill", summary: [] });
    const { headlines } = readRecording(events);
    expect(headlines.filter((h) => h.reactions.length > 0).map((h) => [h.town, h.headline])).toEqual([["harbor", "Fog"], ["hill", "Snow"]]);
  });
});
