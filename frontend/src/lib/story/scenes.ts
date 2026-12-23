/**
 * scenes — one moment of the recording, made into a step of the story.
 *
 * Each function takes a fact (a conversation, a change of mind, a headline, a
 * ballot) and returns the step that plays it: what is heard, what the narrator
 * adds, how long it deserves. Hand-written notes win over templates. Nothing
 * is decided here about which moments to tell.
 */
import type { InfluenceRef } from "../../types/messages";
import { LEFT_OUT, asProse, bridges, cutLine, finish, isVerbatim, typeset, unowned } from "./cut.ts";
import type { Judged } from "./direct.ts";
import { captionForCount, captionForNews, captionForTalk, captionForTurn, captionForVote, type Cast, type Told } from "./narrate.ts";
import { stayedAway } from "../ballots.ts";
import { wentAlong } from "../pushes.ts";
import type { CountNote, NewsNote, Quote, TalkNote, TurnNote, VoteNote } from "./notes.ts";
import { CAPTION_MAX, PAGE_MAX, TIMES, captionMs, leadMs, newsMs, pagesMs, turnMs, voteMs } from "./pace.ts";
import type { Headline, Recording, Shift, Talk } from "./record.ts";
import type { CountStep, NewsStep, StoryCause, StoryLine, TalkStep, TurnStep, VoteStep } from "./types.ts";

/** Everything a scene needs to know about the world it is in. */
export interface Stage {
  rec: Recording;
  cast: Cast;
  told: Told;
  undecided: string;
  /** Option ids and every name they go by. */
  options: ReadonlyArray<{ id: string; label: string; name: string }>;
  townName: string;
  /** False for residents whose own story says they cannot vote. */
  eligible(agentId: string): boolean;
  /** How far each resident travels over the recording, 0..1. */
  far: ReadonlyMap<string, number>;
}

/** Longest quote outside a conversation. */
export const QUOTE_MAX = 150;

/** Longest reason: two lines beside a face. */
const CAUSE_MAX = 110;

const optionNames = (s: Stage): string[] => s.options.flatMap((o) => [o.label, o.name, o.name.split(" ").at(-1) ?? o.name]);

function words(rec: Recording, at: number): string {
  const e = rec.events[at];
  return e?.type === "agent_speech" ? e.text : "";
}

/** A quote from a note, set in type, or a complaint naming the scene. */
function quoted(quote: string, source: string, where: string): string {
  if (quote.includes(LEFT_OUT)) throw new Error(`${where}: words were left out of the recording here: "${quote}"`);
  if (!isVerbatim(quote, source)) throw new Error(`${where}: not in the recording, word for word: "${quote}"`);
  return typeset(quote);
}

/** Every page of a noted quote, ready for the stage. One may begin with an
 *  ellipsis, and has to where words were left out of the recording before it. */
function pagesOf(quote: readonly string[], source: string, where: string): string[] {
  const pages = quote.map((p) => quoted(unowned(p), source, where));
  const owns = quote.map((p) => unowned(p) !== p);
  const joined = pages.slice(1).findIndex((p, i) => !owns[i + 1] && bridges([pages[i], p], source));
  if (joined >= 0) throw new Error(`${where}: words were left out of the recording before "${pages[joined + 1]}"; begin it with "… "`);
  return finish(pages, source).map((p, i) => (owns[i] ? `… ${p}` : p));
}

const each = (x: string | string[] | undefined): string[] => (x === undefined ? [] : typeof x === "string" ? [x] : x);

/** A noted quote as a card shows it: its pages, and their English if any. */
function paged({ quote, gloss }: Partial<Quote>, source: string, where: string): { text: string; pages: string[]; gloss?: string[] } {
  const pages = pagesOf(each(quote), source, where);
  const english = each(gloss).map(typeset);
  if (english.length > 0 && english.length !== pages.length) throw new Error(`${where}: ${pages.length} pages and ${english.length} glosses`);
  return { text: asProse(pages, source), pages, ...(english.length > 0 ? { gloss: english } : {}) };
}

function told(caption: string | undefined, where: string): string | undefined {
  if (caption === undefined) return undefined;
  const text = typeset(caption.trim());
  if (text.length > CAPTION_MAX) throw new Error(`${where}: ${text.length} characters, at most ${CAPTION_MAX}: "${text}"`);
  return text || undefined;
}

/* ── Conversations ────────────────────────────────────────── */

/** Silence before the next voice: a breath, or most of a second when the
 *  answer will not be welcome. */
function gapBefore(stage: Stage, talk: Talk, next: StoryLine | undefined, last: StoryLine): number {
  if (!next) return 210;
  const [a, b] = [last.agentId, next.agentId].map((p) => stage.cast.option(talk.stances[p]?.option));
  return next.tone === "negative" && a !== null && b !== null && a !== b ? 820 : 210;
}

/** The lines of a talk the way the cut hears them. */
function linesFor(stage: Stage, talk: Talk, judged: Judged | undefined, note?: TalkNote, heard: string[] = []): StoryLine[] {
  const { rec } = stage;
  const lines: StoryLine[] = [];
  const chosen = new Map((note?.say ?? []).map(([at, ...pages]) => [at, pages]));
  const strongest = judged?.cited[0];
  const at = note?.say ? talk.lines.filter((l) => chosen.has(l)) : talk.lines.slice(0, 4);
  if (note?.say && at.length !== note.say.length) throw new Error(`talk ${talk.id}: a note quotes a line that is not in this talk`);
  at.forEach((l, i) => {
    const e = rec.events[l];
    if (e.type !== "agent_speech") return;
    const by = chosen.get(l);
    const own: string[] = [];
    let trimmed = true;
    let gesture: StoryLine["gesture"];
    if (by) {
      own.push(...pagesOf(by, e.text, `talk ${talk.id}, line ${l}`));
      trimmed = own.join(" ").length < e.text.length - 2;
      gesture = cutLine(e.text)?.gesture;
    } else {
      const cut = cutLine(e.text, {
        topic: talk.topic, options: optionNames(stage), heard,
        note: strongest && strongest.shift.agentId !== e.agent_id ? strongest.note : undefined,
        opens: i === 0, closes: i === at.length - 1,
      });
      if (!cut) return;
      own.push(...cut.pages);
      ({ trimmed, gesture } = cut);
    }
    const gloss = note?.gloss?.[String(l)]?.map(typeset);
    lines.push({
      at: l, agentId: e.agent_id, pages: own, ms: pagesMs(own), tone: e.sentiment ?? "neutral",
      ...(trimmed ? { trimmed } : {}), ...(gesture ? { gesture } : {}), ...(gloss ? { gloss } : {}),
    });
  });
  for (const line of lines) {
    for (const p of line.pages) if (p.length > PAGE_MAX + 4) throw new Error(`talk ${talk.id}, line ${line.at}: a page of ${p.length} characters`);
  }
  // The line that will be remembered is one the moved person heard, not said.
  const turned = judged?.flip?.shift.agentId;
  const key = lines.find((l) => l.at === note?.key)
    ?? lines.find((l) => l.at === judged?.key && l.agentId !== turned)
    ?? [...lines].reverse().find((l) => l.agentId !== turned);
  if (key && (note?.key !== undefined || judged?.flip)) key.key = true;
  lines.forEach((l, i) => { l.ms += gapBefore(stage, talk, lines[i + 1], l); });
  return lines;
}

export function talkStep(stage: Stage, talk: Talk, judged: Judged | undefined, turnAt: Shift | undefined, note: TalkNote | undefined, heard: string[]): TalkStep {
  const { rec, cast } = stage;
  const lines = linesFor(stage, talk, judged, note, heard);
  const where = `talk ${talk.id}`;
  const previous = [...rec.talks].reverse().find((t) => t.start < talk.start && t.people.length === talk.people.length && t.people.every((p) => talk.people.includes(p)));
  const first = lines[0] ? words(rec, lines[0].at) : "";
  const speaker = lines[0]?.agentId;
  const people = speaker ? [speaker, ...talk.people.filter((p) => p !== speaker)] : talk.people;
  const since = previous ? rec.shifts.find((s) => s.at > previous.end && s.at < talk.start && talk.people.includes(s.agentId) && s.was !== null && s.was !== s.now) : undefined;
  const mover = rec.shifts.find((s) => s.at < talk.start && s.was !== null && s.was !== s.now && talk.people.includes(s.agentId)
    && s.influences.some((x) => x.weight >= 0.3 && talk.people.some((p) => p !== s.agentId && causer(rec, x, s.agentId) === p)));
  const caption = captionForTalk({
    id: talk.id, people, place: talk.place, topic: talk.topic, beat: beatOf(rec, talk.town, talk.round), before: talk.before,
    sameSpot: previous?.place === talk.place, asks: /\?\s*$/.test(first.trim()) || /\?[^?]{0,80}$/.test(first),
    stances: Object.fromEntries(Object.entries(talk.stances).map(([p, s]) => [p, s.option])),
    moved: mover ? { by: talk.people.find((p) => p !== mover.agentId) ?? people[0], whom: mover.agentId } : null,
    changed: since ? { who: since.agentId, was: since.was ?? "", now: since.now } : null,
    turned: turnAt?.agentId ?? null,
  }, cast, stage.told);
  const setup = note?.setup !== undefined || note?.say ? told(note?.setup, `${where} setup`) : caption.setup;
  const after = note?.after !== undefined || note?.say ? told(note?.after, `${where} after`) : caption.after;
  const lead = leadMs(setup);
  const spoken = lines.length > 0 ? lines.reduce((n, l) => n + l.ms, 0) : TIMES.wordless;
  return {
    kind: "talk", from: talk.start, to: talk.end, ms: lead + spoken + (after ? captionMs(after) + 500 : TIMES.silence),
    id: talk.id, people, place: talk.place, topic: typeset(note?.topic ?? caption.topic), title: typeset(note?.title ?? caption.title),
    ...(setup ? { setup } : {}), lead, lines, ...(after ? { after } : {}),
    ...(turnAt ? { turned: turnAt.agentId, turnAt: turnAt.at } : {}), before: talk.before,
  };
}

function beatOf(rec: Recording, town: string, round: number): string | null {
  const beat = rec.beats.get(town)?.find((b) => b.round === round);
  if (beat?.beat) return beat.beat;
  const hour = Number(beat?.clock?.slice(0, 2) ?? NaN);
  return Number.isNaN(hour) ? null : hour < 11 ? "morning" : hour < 15 ? "midday" : "evening";
}

/* ── Changes of mind ──────────────────────────────────────── */

/** Whoever an influence came from, looked up when the record left it out. */
function causer(rec: Recording, x: InfluenceRef, moved: string): string | undefined {
  if (x.agent_id) return x.agent_id;
  if (x.kind !== "conversation") return undefined;
  return rec.talk.get(x.ref.replace(/^conv:/, ""))?.people.find((p) => p !== moved);
}

/** Engine notes name options and issues by id. People do not. */
function clean(note: string, stage: Stage): string {
  let out = note;
  for (const o of stage.options) out = out.replace(new RegExp(`\\b${o.id}\\b`, "g"), o.label);
  return typeset(out.replace(/\b[a-z]+(?:-[a-z]+)+(?=$|[.,])/g, (id) => (/^(?:cost-of-living)$/.test(id) ? id.replaceAll("-", " ") : id)).trim());
}

/** The people whose words did it, strongest first: the ones that went the way
 *  of the change, or whoever is cited when the record names nobody who did. */
function moversOf(stage: Stage, s: Shift): Array<{ agentId: string; place?: string }> {
  const { rec } = stage;
  const cited = s.influences.filter((x) => x.kind === "conversation" && x.weight >= 0.25);
  const along = cited.filter((x) => wentAlong(x, s.now === stage.undecided));
  return (along.length > 0 ? along : cited)
    .sort((a, b) => b.weight - a.weight)
    .flatMap((x) => {
      const agentId = causer(rec, x, s.agentId);
      return agentId ? [{ agentId, place: rec.talk.get(x.ref.replace(/^conv:/, ""))?.place }] : [];
    });
}

/** What the record cites, the causes that point the way of the change first. */
export function causesOf(stage: Stage, s: Shift): StoryCause[] {
  const { rec } = stage;
  const along = (x: InfluenceRef): number => Number(wentAlong(x, s.now === stage.undecided));
  const kinds: Record<string, StoryCause["kind"]> = { conversation: "talk", news: "news", gossip: "event", event: "event", god_view: "event" };
  const causes = s.influences
    .filter((x) => x.weight > 0 && (x.note ?? "").trim())
    .map((x, i) => ({ x, i }))
    .sort((a, b) => along(b.x) - along(a.x) || b.x.weight - a.x.weight || a.i - b.i)
    .map(({ x }): StoryCause => {
      const who = causer(rec, x, s.agentId);
      const talkId = x.kind === "conversation" ? x.ref.replace(/^conv:/, "") : undefined;
      return {
        kind: kinds[x.kind] ?? "own", ...(who ? { agentId: who } : {}), ...(talkId && rec.talk.has(talkId) ? { talkId } : {}),
        note: clean(x.note ?? "", stage), weight: x.weight,
      };
    });
  if (causes.length > 0) return causes;
  // Older recordings cite nothing; the reason they gave is all there is.
  const own = cutLine(s.reasoning, { max: 120, options: optionNames(stage) });
  return own ? [{ kind: "own", note: own.pages.join(" "), weight: 1 }] : [];
}

/** The causes as the editor tells them: each must be one the record gives.
 *  What a resident was thinking is on record whether it was cited or not. */
function toldCauses(recorded: StoryCause[], told: NonNullable<TurnNote["because"]>, thought: boolean, where: string): StoryCause[] {
  const left = [...recorded];
  return told.map(([who, say]) => {
    const i = left.findIndex((c) => (who === "news" || who === "own" ? c.kind === who : c.agentId === who));
    const cause = i >= 0 ? left.splice(i, 1)[0] : who === "own" && thought ? { kind: "own" as const, weight: 1 } : null;
    if (!cause) throw new Error(`${where}: the record does not say that ${who} had anything to do with it`);
    const note = typeset(say.trim());
    if (note.length > CAUSE_MAX) throw new Error(`${where}: ${note.length} characters, at most ${CAUSE_MAX}: "${note}"`);
    return { ...cause, note };
  });
}

export function turnStep(stage: Stage, s: Shift, note?: TurnNote): TurnStep {
  const { rec, cast } = stage;
  const recorded = causesOf(stage, s);
  const by = moversOf(stage, s);
  const past = rec.shifts.filter((p) => p.agentId === s.agentId && p.at < s.at && p.now !== stage.undecided && p.now !== s.was).map((p) => p.now);
  const rippled = by.map((c) => c.agentId).find((p) => rec.shifts.some((q) => q.agentId === p && q.at < s.at && q.was !== null && q.was !== q.now));
  const today = new Set(rec.talks.filter((t) => t.day === s.day && t.end <= s.at && t.people.includes(s.agentId)).flatMap((t) => t.people));
  const caption = captionForTurn({
    id: `${s.at}`, agentId: s.agentId, was: s.was ?? stage.undecided, now: s.now, confidence: s.to, past,
    by, rippled, news: recorded[0]?.kind === "news", cites: s.influences.length > 0, met: Math.max(0, today.size - 1),
  }, cast, stage.told);
  const where = `turn ${s.at}`;
  const setup = note?.setup !== undefined ? told(note.setup, `${where} setup`) : caption.setup;
  const after = note?.after !== undefined ? told(note.after, `${where} after`) : caption.after;
  // A reason whose words were all left out says nothing, and nobody needs to
  // be told twice: one the setup has just quoted goes as well.
  const because = note?.because
    ? toldCauses(recorded, note.because, Boolean(s.reasoning.trim()), where)
    : recorded.filter((c) => c.note.replaceAll(LEFT_OUT, "").trim() && (!setup || !isVerbatim(c.note, setup)));
  // A caption may quote the person whose mind it was; the words must be theirs.
  for (const line of [note?.setup, note?.after, ...(note?.because ?? []).map(([, say]) => say)]) {
    for (const [, quote] of typeset(line ?? "").matchAll(/“([^”]+)”/g)) quoted(quote.replace(/[.,]$/, ""), said(rec, s), where);
  }
  return {
    kind: "turn", from: s.at, to: s.at + 1, ms: turnMs(setup, after), at: s.at, agentId: s.agentId, was: s.was ?? stage.undecided, now: s.now,
    title: typeset(note?.title ?? caption.title), ...(setup ? { setup } : {}), ...(after ? { after } : {}), because,
  };
}

/** Everything a resident said that a caption about their change may quote. */
function said(rec: Recording, s: Shift): string {
  const today = rec.talks.filter((t) => t.start < s.at && s.day - t.day <= 1 && t.people.includes(s.agentId)).flatMap((t) => t.lines.map((l) => words(rec, l)));
  const e = rec.events[s.at];
  const reason = e.type === "opinion_changed" ? e.reason ?? "" : "";
  return [s.reasoning, reason, ...s.influences.map((x) => x.note ?? ""), ...today].join(" ");
}

/* ── Headlines ────────────────────────────────────────────── */

export function newsStep(stage: Stage, item: Headline, until: number, note?: NewsNote): NewsStep {
  const { rec } = stage;
  const voices = item.reactions.filter((r) => rec.people.get(r.agent_id)?.tier !== "neighbor");
  let reaction: NewsStep["reaction"];
  if (note?.who) {
    const r = item.reactions.find((x) => x.agent_id === note.who);
    if (!r) throw new Error(`news ${item.id}: ${note.who} did not react to it`);
    reaction = { agentId: r.agent_id, ...paged(note, r.reasoning, `news ${item.id}`) };
  } else {
    const best = voices
      .map((r) => ({ r, cut: cutLine(r.reasoning, { max: 130, options: optionNames(stage), topic: item.headline }) }))
      .filter((x) => x.cut)
      .sort((a, b) => (b.cut?.score ?? 0) - (a.cut?.score ?? 0) || a.r.at - b.r.at)[0];
    if (best?.cut) reaction = { agentId: best.r.agent_id, text: best.cut.pages.join(" "), pages: best.cut.pages };
  }
  const caption = captionForNews({ id: item.id, town: stage.townName, beat: beatOf(rec, item.town, item.round) }, stage.told);
  const title = told(note?.title, `news ${item.id}`) ?? caption.title;
  const headline = typeset(item.headline);
  return {
    kind: "news", from: item.at, to: Math.max(item.at + 1, Math.min(item.end, until)), at: item.at, headline, title,
    ms: newsMs(title, headline, reaction?.pages ?? []), ...(reaction ? { reaction } : {}),
  };
}

/* ── The vote and the count ───────────────────────────────── */

export function voteStep(stage: Stage, ballot: Recording["ballots"][number], note?: VoteNote): VoteStep {
  const { rec, cast } = stage;
  const eligible = stage.eligible(ballot.agent_id);
  const last = rec.shifts.filter((s) => s.agentId === ballot.agent_id).at(-1);
  const own = note?.quote ? paged(note, everything(rec, ballot.agent_id, ballot.at), `vote ${ballot.agent_id}`) : undefined;
  const reason = own?.text ?? (eligible && ballot.option ? cutLine(last?.reasoning ?? "", { max: 110, options: optionNames(stage) })?.pages.join(" ") : undefined);
  const clock = rec.beats.get(rec.people.get(ballot.agent_id)?.town ?? ballot.town)?.find((b) => b.round === ballot.round)?.clock;
  const title = told(note?.title, `vote ${ballot.agent_id}`)
    ?? captionForVote({ agentId: ballot.agent_id, option: ballot.option, reason: ballot.reason, clock, eligible }, cast).title;
  return {
    kind: "vote", from: ballot.at, to: ballot.at + 1, ms: voteMs(title, reason),
    agentId: ballot.agent_id, title, ...(reason ? { reason } : {}), ...(own?.gloss ? { gloss: own.gloss } : {}), eligible,
    ...(eligible && stayedAway(ballot) ? { absent: true } : {}),
  };
}

/** Whatever a resident is on record as saying or thinking before a moment. */
function everything(rec: Recording, who: string, before: number): string {
  const out = [...(rec.people.get(who)?.idle_thoughts ?? [])];
  for (let i = 0; i < before; i++) {
    const e = rec.events[i];
    if (e.type === "agent_speech" && e.agent_id === who) out.push(e.text);
    else if (e.type === "news_reaction" && e.reaction.agent_id === who) out.push(e.reaction.reasoning ?? "");
    else if (e.type === "opinion_changed" && e.agent_id === who) out.push(e.new_opinion.reasoning ?? "");
  }
  return out.join(" ");
}

export function countStep(stage: Stage, from: number, to: number, clock: string | null, leads: readonly string[], heard: readonly string[], note?: CountNote): CountStep {
  const { rec } = stage;
  // The last thing each of them is on record as saying.
  const last = (id: string): string => rec.headlines.flatMap((h) => h.reactions).filter((r) => r.agent_id === id).at(-1)?.reasoning
    ?? rec.shifts.filter((s) => s.agentId === id).at(-1)?.reasoning ?? "";
  const closing = note?.closing
    ? note.closing.map((c) => held({ agentId: c.who, ...paged(c, last(c.who), `count, ${c.who}`) }))
    : leads.slice(0, 4).flatMap((id) => {
      const cut = cutLine(last(id), { max: 130, options: optionNames(stage), closes: true });
      // Nobody closes on something we have already heard them say.
      return cut && !heard.includes(cut.pages.join(" ")) ? [held({ agentId: id, text: cut.pages.join(" "), pages: cut.pages })] : [];
    });
  for (const c of closing) if (c.text.length > QUOTE_MAX) throw new Error(`count, ${c.agentId}: ${c.text.length} characters`);
  const title = told(note?.title, "count") ?? captionForCount({ clock, town: stage.townName }).title;
  return { kind: "count", from, to, ms: TIMES.countOpens + closing.reduce((n, c) => n + c.ms, 0) + TIMES.countCloses, title, closing };
}

/** A last word, and the silence after it. */
const held = <C extends { pages: string[] }>(c: C): C & { ms: number } => ({ ...c, ms: pagesMs(c.pages) + 500 });
