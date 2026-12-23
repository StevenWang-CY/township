/**
 * check — a story that breaks its promises is not published.
 *
 * Steps cover the recording once, in order; every quote is in it, word for
 * word; nothing is longer than a viewer can read; and the engine's own words
 * never reach the screen. The builder runs this on everything it makes, and
 * the tests run it on what is committed.
 */
import { MACHINERY, flat, isVerbatim, plain } from "./cut.ts";
import { CAPTION_MAX, PAGE_MAX, TOPIC_MAX } from "./pace.ts";
import type { Recording } from "./record.ts";
import { isStock } from "./stock.ts";
import { isScene, type StoryStep, type TownStory } from "./types.ts";

/** Ids, field names and anything else that was never meant to be read. */
const LEAKED = /\b[a-z]+_[a-z_]+\b|\bconv:|\bnews:|\bundefined\b|\bnull\b|\bNaN\b|\[object /;
/** Fields for the program, not for the reader. */
const UNREAD = new Set(["agentId", "id", "talkId", "people", "turned", "was", "now", "kind", "gesture"]);

function captionsOf(step: StoryStep): Array<[string, string | undefined]> {
  switch (step.kind) {
    case "card": return [["line", step.line]];
    case "talk": case "turn": return [["setup", step.setup], ["after", step.after]];
    case "news": case "vote": case "count": return [["title", step.title]];
    default: return [];
  }
}

const onRecord = new WeakMap<Recording, string>();

/** Everything anybody in a recording said, thought or gave as a reason. */
function record(rec: Recording): string {
  const known = onRecord.get(rec);
  if (known !== undefined) return known;
  const texts = rec.roster.flatMap((a) => a.idle_thoughts ?? []);
  for (const e of rec.events) {
    if (e.type === "agent_speech") texts.push(e.text);
    else if (e.type === "news_reaction") texts.push(e.reaction.reasoning ?? "");
    else if (e.type === "opinion_changed") texts.push(e.new_opinion.reasoning ?? "", e.reason ?? "", ...(e.influences ?? []).map((x) => x.note ?? ""));
  }
  const all = texts.map((t) => flat(plain(t).text)).join("\n").toLowerCase();
  onRecord.set(rec, all);
  return all;
}

export function checkStory(story: TownStory, rec: Recording): void {
  const { events } = rec;
  const fail = (step: StoryStep | null, why: string): never => {
    throw new Error(`story ${story.scenario}/${story.feed}/${story.town}${step ? `, ${step.kind} at ${step.from}` : ""}: ${why}`);
  };
  const said = (at: number): string => { const e = events[at]; return e?.type === "agent_speech" ? e.text : ""; };

  // A narrator may quote people, not make them up.
  const quotes = (text: string | undefined): string[] => [...(text ?? "").matchAll(/“([^”]+)”/g)].map(([, q]) => q.replace(/[.,]$/, ""));
  const heard = (step: StoryStep | null, text: string | undefined): void => {
    for (const q of quotes(text)) if (!record(rec).includes(flat(q).toLowerCase())) fail(step, `quotes something nobody said: “${q}”`);
  };

  if (story.events !== events.length) fail(null, `cut from ${story.events} events, the recording has ${events.length}`);
  let at = 0;
  for (const s of story.steps) {
    if (s.from !== at) fail(s, `starts at ${s.from}, the last step ended at ${at}`);
    if (s.to <= s.from) fail(s, "covers nothing");
    if (!(s.ms > 0)) fail(s, "takes no time");
    at = s.to;
    for (const [part, text] of captionsOf(s)) {
      if (text && text.length > CAPTION_MAX) fail(s, `${part} is ${text.length} characters`);
      heard(s, text);
    }
    if (isScene(s)) heard(s, s.title);
    if (s.kind === "turn") for (const c of s.because) heard(s, c.note);
    if (LEAKED.test(JSON.stringify(s, (k, v) => (UNREAD.has(k) ? undefined : v)))) fail(s, "leaks an id");
    if (s.kind === "talk") {
      if (s.topic.length > TOPIC_MAX) fail(s, `topic is ${s.topic.length} characters: ${s.topic}`);
      let last = s.from;
      for (const l of s.lines) {
        if (l.at <= last - 1 || l.at >= s.to) fail(s, `line ${l.at} is outside it or out of order`);
        last = l.at + 1;
        const raw = said(l.at);
        if (!raw || isStock(raw)) fail(s, `line ${l.at} is not something they said`);
        for (const p of l.pages) {
          if (p.length > PAGE_MAX + 4) fail(s, `a page of ${p.length} characters`);
          if (!isVerbatim(p, raw)) fail(s, `not word for word at ${l.at}: ${p}`);
          if (MACHINERY.test(p)) fail(s, `mentions the machinery: ${p}`);
        }
        if (l.gloss && l.gloss.length !== l.pages.length) fail(s, `line ${l.at} has ${l.pages.length} pages and ${l.gloss.length} glosses`);
      }
    }
    if (s.kind === "turn") {
      if (events[s.at]?.type !== "opinion_changed") fail(s, "no change of mind there");
      // The talk we were shown on the way to it has to be one of the reasons.
      const led = story.steps.find((t) => t.kind === "talk" && t.turned === s.agentId && t.turnAt === s.at);
      if (led?.kind === "talk" && !s.because.some((c) => c.talkId === led.id)) fail(s, `does not give as a reason the talk that led to it, "${led.title}"`);
    }
    if (s.kind === "news" && events[s.at]?.type !== "news_injected") fail(s, "no headline there");
  }
  if (at !== events.length) fail(null, `steps end at ${at} of ${events.length}`);
  for (const text of [story.premise, ...story.days.map((d) => d.title)]) heard(null, text);
  if (Math.abs(story.ms - story.steps.reduce((n, s) => n + s.ms, 0)) > 0.5) fail(null, "ms is not the sum of its steps");
}
