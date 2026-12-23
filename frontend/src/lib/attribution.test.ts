import { describe, expect, it } from "vitest";
import { attributeOpinion, causeText, firstSentence, newsRef, overlapCount, readCauses, tokens, type Cause, type PendingCauses, type RecordLookup } from "./attribution";
import type { InfluenceRef, OpinionChangedEvent } from "../types/messages";

function shift(over: Partial<OpinionChangedEvent> = {}): OpinionChangedEvent {
  return {
    type: "opinion_changed",
    agent_id: "tom",
    agent_name: "Tom",
    town: "dover",
    old_opinion: { candidate: "undecided", confidence: 30, reasoning: "", top_issues: [] },
    new_opinion: {
      candidate: "mejia",
      confidence: 62,
      reasoning: "Rent keeps climbing and Carlos made the case on housing. I also read about the ACA subsidies expiring.",
      top_issues: ["housing"],
    },
    ...over,
  };
}

const pending: PendingCauses = {
  conversations: [
    { id: "c1", partnerId: "carlos", partnerName: "Carlos", topic: "rent", round: 2 },
    { id: "c2", partnerId: "esperanza", partnerName: "Esperanza", topic: "schools", round: 2 },
  ],
  news: [
    { id: "aca", headline: "ACA subsidies set to expire, premiums to climb", round: 2 },
    { id: "weather", headline: "Sunny skies over Morris County", round: 2 },
  ],
  gossip: [{ id: "g1", fromId: "priya", fromName: "Priya", fromTown: "montclair", message: "…" }],
};

describe("attributeOpinion", () => {
  it("passes engine citations through untouched", () => {
    const evt = shift({
      trigger: { kind: "news", news_id: "aca", headline: "ACA subsidies" },
      influences: [{ kind: "news", ref: "news:aca", direction: "toward", weight: 0.7, note: "ACA" }],
      reason: "The subsidies story did it.",
    });
    const a = attributeOpinion(evt, pending, () => "hathaway");
    expect(a.derived).toBe(false);
    expect(a.trigger?.kind).toBe("news");
    expect(a.influences).toHaveLength(1);
    expect(a.reason).toBe("The subsidies story did it.");
  });

  it("scores a partner who holds the new stance above one who does not", () => {
    const a = attributeOpinion(shift(), pending, (id) => (id === "carlos" ? "mejia" : "hathaway"));
    expect(a.derived).toBe(true);
    const carlos = a.influences.find((i) => i.agent_id === "carlos");
    const esperanza = a.influences.find((i) => i.agent_id === "esperanza");
    expect(carlos?.weight).toBe(0.6);
    expect(carlos?.direction).toBe("toward");
    expect(esperanza?.weight).toBe(0.3);
    expect(a.trigger).toMatchObject({ kind: "conversation", conversation_id: "c1", partner_ids: ["carlos"] });
  });

  it("scores a headline whose words appear in the reasoning higher than one that does not", () => {
    const a = attributeOpinion(shift(), pending, () => undefined);
    const aca = a.influences.find((i) => i.ref === "news:aca");
    const weather = a.influences.find((i) => i.ref === "news:weather");
    expect(aca?.weight).toBe(0.4);
    expect(weather?.weight).toBe(0.2);
    expect(a.influences.find((i) => i.kind === "gossip")?.weight).toBe(0.3);
  });

  it("caps citations at six, strongest first, and takes the trigger from the top", () => {
    const busy: PendingCauses = {
      conversations: Array.from({ length: 5 }, (_, i) => ({ id: `c${i}`, partnerId: `p${i}`, partnerName: `P${i}`, topic: "taxes", round: 1 })),
      news: Array.from({ length: 4 }, (_, i) => ({ id: `n${i}`, headline: `Headline ${i}`, round: 1 })),
      gossip: [],
    };
    const a = attributeOpinion(shift(), busy, () => "mejia");
    expect(a.influences).toHaveLength(6);
    expect(a.influences.every((i, k, arr) => k === 0 || arr[k - 1].weight >= i.weight)).toBe(true);
    expect(a.trigger?.kind).toBe("conversation");
  });

  it("says what they had heard in whole sentences, and each headline once", () => {
    const again = { ...pending.news[0], round: 3 };
    const { influences } = attributeOpinion(shift(), { ...pending, news: [...pending.news, again] }, () => undefined);
    expect(influences.filter((i) => i.kind === "news")).toHaveLength(2);
    expect(influences.find((i) => i.agent_id === "carlos")?.note).toBe("They had talked about rent.");
    expect(influences.find((i) => i.kind === "gossip")?.note).toBe("Word had come from another town.");
  });

  it("marks a first opinion as a seed and an unexplained change as reflection", () => {
    const seed = attributeOpinion(shift({ old_opinion: null }), undefined, () => undefined);
    expect(seed.trigger?.kind).toBe("seed");
    expect(seed.influences[0]?.kind).toBe("seed");
    const quiet = attributeOpinion(shift(), { conversations: [], news: [], gossip: [] }, () => undefined);
    expect(quiet.trigger?.kind).toBe("reflection");
    expect(quiet.influences).toHaveLength(0);
  });

  it("uses the first sentence of the reasoning as the reason, clipped", () => {
    const a = attributeOpinion(shift(), pending, () => undefined);
    expect(a.reason).toBe("Rent keeps climbing and Carlos made the case on housing.");
    const long = "a".repeat(200) + ". More.";
    expect(firstSentence(long)!.length).toBeLessThanOrEqual(160);
    expect(firstSentence("")).toBeNull();
  });
});

describe("causeText", () => {
  const names = (id: string) => ({ carlos: "Carlos", priya: "Priya" })[id];
  const say = (over: Partial<Cause>) => causeText({ kind: "talk", agentId: null, talkId: null, headline: null, newsId: null, note: "", argued: null, weight: 0.5, way: "with", ...over }, names);
  it("reads like a clause", () => {
    expect(say({ agentId: "carlos", note: "They had talked about rent." })).toBe("after talking with Carlos about rent");
    expect(say({ agentId: "carlos", note: "His point about rent holds up." })).toBe("after talking with Carlos");
    expect(say({ kind: "news", headline: "ACA subsidies set to expire" })).toBe("after reading “ACA subsidies set to expire”");
    expect(say({ kind: "word", agentId: "priya" })).toBe("after word from Priya");
    expect(say({ kind: "event", note: "Town hall at the village hall" })).toBe("after the town hall at the village hall");
    expect(say({ kind: "event", note: "The bridge closes", headline: "The bridge closes" })).toBe("after hearing “The bridge closes”");
    expect(causeText(undefined, names)).toBe("after thinking it over");
  });
});

describe("readCauses", () => {
  const record: RecordLookup = {
    participants: (id) => (id === "c1" ? ["tom", "carlos"] : undefined),
    headline: (id, start) => (id === "aca" ? "ACA subsidies set to expire" : start || null),
  };
  const read = (from: string, to: string, influences: Array<Partial<InfluenceRef>>) =>
    readCauses({ agentId: "tom", from, to, influences: influences.map((i) => ({ kind: "conversation", ref: "conv:c1", direction: "toward", weight: 0.5, ...i }) as InfluenceRef) }, record, "undecided");

  it("puts whatever pulled the way of the change first, however light", () => {
    const [first, second] = read("undecided", "mejia", [
      { weight: 0.9, direction: "away", note: "Greg Hill made the case for hathaway on taxes" },
      { weight: 0.2, direction: "toward", note: "Ana Gómez made the case for mejia on healthcare" },
    ]);
    expect(first).toMatchObject({ way: "with", argued: { option: "mejia", issue: "healthcare" } });
    expect(second).toMatchObject({ way: "against", argued: { option: "hathaway", issue: "taxes" } });
  });

  it("does not credit a case for the old stance with letting go of it", () => {
    const [first, second] = read("hathaway", "undecided", [
      { weight: 0.8, direction: "away", note: "Greg Hill made the case for hathaway" },
      { weight: 0.3, direction: "away", note: "ACA subsidies set to → mejia on healthcare", kind: "news", ref: "news:aca" },
    ]);
    expect(first).toMatchObject({ kind: "news", way: "with", headline: "ACA subsidies set to expire", newsId: "aca" });
    expect(second).toMatchObject({ kind: "talk", way: "against" });
  });

  it("is unsure of a resident's own note that does not say which way it pulled", () => {
    expect(read("undecided", "mejia", [{ direction: "away", note: "Greg had a point about the bills." }])[0].way).toBe("unsure");
    expect(read("undecided", "mejia", [{ note: "Carlos lost his insurance." }])[0]).toMatchObject({ way: "with", argued: null });
  });

  it("finds who was speaking in the conversation when the note leaves them out", () => {
    expect(read("undecided", "mejia", [{ agent_id: null }])[0].agentId).toBe("carlos");
    expect(read("undecided", "mejia", [{ agent_id: null, ref: "conv:gone" }])[0].agentId).toBeNull();
  });

  it("leaves the speaker's name to the page, and quotes what a visitor said had happened", () => {
    const named: RecordLookup = { ...record, name: () => "Ana Gómez" };
    const [cause] = readCauses({ agentId: "tom", from: "undecided", to: "mejia", influences: [
      { kind: "conversation", ref: "conv:c1", agent_id: "ana", direction: "toward", weight: 0.5, note: "Ana Gómez: Medicare for everybody" }] }, named, "undecided");
    expect(cause.note).toBe("Medicare for everybody");
    expect(read("undecided", "mejia", [{ kind: "god_view", ref: "god:1", note: "The bridge closes" }])[0]).toMatchObject({ kind: "event", headline: "The bridge closes" });
  });

  it("leaves out where they started", () => {
    expect(read("undecided", "mejia", [{ kind: "seed", ref: "seed" }])).toEqual([]);
  });
});

describe("helpers", () => {
  it("tokenizes content words and slugs headlines", () => {
    expect([...tokens("ACA subsidies set to expire, premiums to climb")]).toEqual(["subsidies", "expire", "premiums", "climb"]);
    expect(overlapCount(tokens("premiums climbing as subsidies expire"), tokens("the subsidies expiring made premiums climb"))).toBe(4);
    expect(newsRef("aca", "x")).toBe("news:aca");
    expect(newsRef(null, "Property taxes: the county weighs in")).toBe("news:property-taxes-the-county-weighs-in");
  });
});
