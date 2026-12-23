/**
 * direct — which conversations are worth the camera.
 *
 * A recording is finite, so a storyteller may look ahead: a talk matters in
 * proportion to the change of mind that later cites it. The rest is craft:
 * people at odds, people on a long road, a phrase one of them will repeat, the
 * last time two old friends sit down. Weights were set by judgement and
 * checked against the recorded campaigns; a scenario's notes can overrule any
 * of it. Pure: the same recording always gives the same scores.
 */
import { keywords, shared } from "./cut.ts";
import { isVoice, type Recording, type Shift, type Talk } from "./record.ts";

const WEIGHT = {
  payoff: 0.38, tension: 0.16, stakes: 0.16, echo: 0.12, thread: 0.1, turning: 0.08, finale: 0.14, stock: -0.45, apart: -0.3,
} as const;

interface Citation {
  /** The change that cites the talk. */
  shift: Shift;
  weight: number;
  toward: boolean;
  note: string;
  gain: number;
}

export interface Judged {
  talk: Talk;
  score: number;
  cited: Citation[];
  /** The change of stance this talk did most for, if any. */
  flip: Citation | null;
  /** The line a later note repeats, or the last one. */
  key: number;
  parts: Record<keyof typeof WEIGHT, number>;
}

/** Points each change of confidence is worth, against a change of stance. */
function magnitude(s: Shift, undecided: string): number {
  if (s.was === null) return 0;
  if (s.was !== s.now) return s.was === undecided || s.now === undecided ? 0.85 : 1;
  return Math.min(0.55, Math.abs(s.to - s.from) / 20);
}

/** How far each resident travels over the whole recording, 0..1. */
export function journeys(rec: Recording, undecided: string): Map<string, number> {
  const out = new Map<string, number>();
  for (const a of rec.roster) {
    const p = rec.shifts.filter((s) => s.agentId === a.id);
    if (p.length === 0) continue;
    const flips = p.slice(1).filter((s, i) => s.now !== p[i].now).length;
    const sides = new Set(p.map((s) => s.now).filter((o) => o !== undecided)).size;
    const range = Math.max(...p.map((s) => s.to)) - Math.min(...p.map((s) => s.to));
    let fall = 0;
    p.forEach((x, i) => {
      for (const y of p.slice(i)) if (x.now === y.now && x.now !== undecided) fall = Math.max(fall, x.to - y.to);
    });
    const far = 0.22 * Math.min(flips, 4) + 0.18 * Math.max(0, sides - 1) + 0.004 * range + 0.006 * fall;
    out.set(a.id, Math.min(1, far) * (isVoice(a) ? 1 : 0.4));
  }
  return out;
}

/** Amounts and names a listener could only have got from somebody else. */
function marks(text: string, common: Set<string>): Set<string> {
  const out = new Set(text.match(/\$\d[\d,.]*\d|\$\d+/g) ?? []);
  // A capital in the middle of a sentence is a name.
  for (const [, name] of text.matchAll(/[a-zà-ÿ,’'] ([A-ZÀ-Þ][a-zà-ÿ]{3,})/g)) if (!common.has(name.toLowerCase())) out.add(name);
  return out;
}

/** Everything the scenario itself says is common ground, not hearsay. */
function threads(rec: Recording, scenarioText: string): Map<Talk, number> {
  const words = new Set((scenarioText.match(/[A-Za-zÀ-ÿ]{4,}/g) ?? []).map((w) => w.toLowerCase()));
  for (const a of rec.roster) for (const w of a.name.match(/[A-Za-zÀ-ÿ]{3,}/g) ?? []) words.add(w.toLowerCase());
  for (const w of "sunday monday tuesday wednesday thursday friday saturday january february march april november december english spanish".split(" ")) words.add(w);

  const firstUse = new Map<string, Map<string, number>>();
  const spoke = (who: string, text: string, at: number): void => {
    for (const m of marks(text, words)) {
      const holders = firstUse.get(m) ?? new Map<string, number>();
      if (!holders.has(who)) holders.set(who, at);
      firstUse.set(m, holders);
    }
  };
  rec.events.forEach((e, i) => {
    if (e.type === "agent_speech") spoke(e.agent_id, e.text, i);
    else if (e.type === "news_reaction") spoke(e.reaction.agent_id, e.reaction.reasoning ?? "", i);
  });
  for (const s of rec.shifts) {
    if (isVoice(rec.people.get(s.agentId))) spoke(s.agentId, `${s.reasoning} ${s.influences.map((x) => x.note ?? "").join(" ")}`, s.at);
  }

  const out = new Map<Talk, number>();
  const add = (t: Talk, n: number) => out.set(t, (out.get(t) ?? 0) + n);
  for (const t of rec.talks) {
    const said = new Set<string>();
    for (const l of t.lines) {
      const e = rec.events[l];
      if (e.type === "agent_speech") for (const m of marks(e.text, words)) if ((firstUse.get(m)?.size ?? 0) >= 3 && (firstUse.get(m)?.size ?? 0) <= 14) said.add(m);
    }
    add(t, said.size / 4);
  }
  for (const holders of firstUse.values()) {
    if (holders.size < 2 || holders.size > 14) continue;
    for (const [who, at] of holders) {
      // Whoever they last talked to, who already had it.
      for (let i = rec.talks.length - 1; i >= 0; i--) {
        const t = rec.talks[i];
        if (t.start >= at || !t.people.includes(who)) continue;
        if (rec.dayOf[at] - t.day > 1) break;
        if (t.people.some((p) => p !== who && (holders.get(p) ?? Infinity) < t.end)) { add(t, 0.5); break; }
      }
    }
  }
  return out;
}

export function judge(rec: Recording, far: ReadonlyMap<string, number>, undecided: string, scenarioText: string): Map<string, Judged> {
  const cited = new Map<string, Citation[]>();
  const pay = new Map<string, number>();
  for (const s of rec.shifts) {
    const total = s.influences.reduce((n, x) => n + x.weight, 0) || 1;
    const size = magnitude(s, undecided) * (isVoice(rec.people.get(s.agentId)) ? 1 : 0.35);
    for (const x of s.influences) {
      if (x.kind !== "conversation") continue;
      const id = x.ref.replace(/^conv:/, "");
      const gain = (size * x.weight) / total;
      cited.set(id, [...(cited.get(id) ?? []), { shift: s, weight: x.weight, toward: x.direction === "toward", note: x.note ?? "", gain }]);
      pay.set(id, (pay.get(id) ?? 0) + gain);
    }
  }
  // On the last day nobody's stance moves; what a talk pays into is a ballot.
  for (const b of rec.ballots) {
    if (!isVoice(rec.people.get(b.agent_id))) continue;
    for (const t of rec.talks) {
      if (t.day === b.day && t.end <= b.at && t.people.includes(b.agent_id)) pay.set(t.id, (pay.get(t.id) ?? 0) + 0.25 + 0.35 * (far.get(b.agent_id) ?? 0));
    }
  }
  const ranked = rec.talks.map((t) => pay.get(t.id) ?? 0).sort((a, b) => a - b);
  const full = ranked[Math.floor(ranked.length * 0.97)] || 1;

  const last = new Map<string, string>();
  const between = new Map<string, number>();
  const pairOf = (t: Talk) => [...t.people].sort().join("|");
  for (const t of rec.talks) {
    last.set(pairOf(t), t.id);
    between.set(pairOf(t), (between.get(pairOf(t)) ?? 0) + (pay.get(t.id) ?? 0));
  }
  const thread = threads(rec, scenarioText);

  const out = new Map<string, Judged>();
  for (const talk of rec.talks) {
    const [x, y] = talk.people.map((p) => talk.stances[p] ?? { option: undecided, confidence: 0 });
    const gap = !y || x.option === y.option ? 0.15 + Math.abs(x.confidence - (y?.confidence ?? x.confidence)) / 200
      : x.option === undecided || y.option === undecided ? 0.6 : 1;
    let heat = 0;
    for (const l of talk.lines) {
      const e = rec.events[l];
      if (e.type !== "agent_speech") continue;
      if (e.sentiment === "negative") heat += 0.12;
      heat += { shake_head: 0.1, point: 0.1, laugh: 0.2 }[e.gesture as string] ?? 0;
    }
    const notes = [...(cited.get(talk.id) ?? [])].sort((a, b) => b.gain - a.gain || a.shift.at - b.shift.at);
    let echo = 0;
    let key = talk.lines.at(-1) ?? talk.start;
    for (const c of notes) {
      const said = keywords(c.note);
      for (const l of talk.lines) {
        const e = rec.events[l];
        if (e.type !== "agent_speech" || e.agent_id === c.shift.agentId) continue;
        const n = shared(said, keywords(e.text));
        if (n > echo) { echo = n; key = l; }
      }
    }
    const flip = notes.find((c) => c.shift.was !== null && c.shift.was !== c.shift.now && isVoice(rec.people.get(c.shift.agentId))) ?? null;
    const parts = {
      payoff: Math.min(1, (pay.get(talk.id) ?? 0) / full),
      tension: Math.min(1, 0.75 * gap + heat),
      stakes: Math.max(...talk.people.map((p) => far.get(p) ?? 0)),
      echo: Math.min(1, echo / 3),
      thread: Math.min(1, thread.get(talk) ?? 0),
      turning: flip ? 1 : talk.before === 0 ? 0.5 : 0,
      finale: talk.before >= 2 && last.get(pairOf(talk)) === talk.id ? Math.min(1, (between.get(pairOf(talk)) ?? 0) / 1.2) : 0,
      stock: talk.stock ? 1 : 0,
      apart: talk.here ? 0 : 1,
    };
    const score = (Object.keys(WEIGHT) as Array<keyof typeof WEIGHT>).reduce((n, k) => n + WEIGHT[k] * parts[k], 0);
    out.set(talk.id, { talk, score, cited: notes, flip, key, parts });
  }
  return out;
}

/** A talk that can be put on stage: written residents, their own words, all
 *  of them standing in this town. */
export function stageable(rec: Recording, talk: Talk, town: string): boolean {
  return talk.town === town && talk.here && !talk.stock && talk.lines.length >= 2 && talk.people.every((p) => isVoice(rec.people.get(p)));
}
