/**
 * people — residents as the page shows them: a face, a figure on their ring,
 * a name in a sentence, an answer with its colour and its word.
 */
import { useMemo, type CSSProperties, type ReactNode } from "react";
import { useScenario } from "../../hooks/useScenario";
import { typeset } from "../../lib/story/cut";
import { displayNames } from "../../lib/story/names";
import type { AgentState } from "../../types/messages";
import { crispTexel, faceWindow, figureWindow, FRAME_H, FRAME_W, paintEverybody } from "./faces";
import { inOne, marked, pieces, settled } from "./model/lines";
import type { Lexicon, Part } from "./model/prose";
import { canVote, PeopleContext, usePeople, type PeopleValue, type Person } from "./usePeople";

const nobody = () => {};

export function PeopleProvider({ roster, following = null, follow = nobody, children }: {
  roster: Record<string, AgentState>;
  following?: string | null;
  follow?: (id: string | null) => void;
  children: ReactNode;
}) {
  const { cast, optionLabel, issueLabel, undecidedId } = useScenario();
  const all = useMemo(() => {
    const everyone = Object.values(roster);
    const tiered = everyone.some((a) => a.tier === "neighbor");
    const names = displayNames(everyone);
    return everyone.map((a): Person => ({
      id: a.id,
      name: typeset(names[a.id].full),
      called: typeset(names[a.id].short),
      plural: names[a.id].plural,
      town: a.home_town ?? a.town,
      occupation: a.occupation,
      voice: !tiered || a.tier !== "neighbor",
      votes: canVote(a),
    }));
  }, [roster]);
  const sheet = useMemo(() => paintEverybody(cast, all.map((p) => p.id)), [cast, all]);
  const byId = useMemo(() => new Map(all.map((p) => [p.id, p])), [all]);
  const lex = useMemo<Lexicon>(() => ({
    undecidedId,
    name: (id) => byId.get(id)?.name ?? id,
    option: (id) => optionLabel(id),
    issue: (id) => issueLabel(id) ?? id.replace(/-/g, " "),
  }), [byId, optionLabel, issueLabel, undecidedId]);
  const value = useMemo<PeopleValue>(() => ({
    all,
    person: (id) => (id ? byId.get(id) : undefined),
    following: following && byId.has(following) ? following : null,
    follow,
    sheet,
    lex,
  }), [all, byId, following, follow, sheet, lex]);
  return (
    <PeopleContext.Provider value={value}>
      <div className="ledger" style={{ "--faces": `url(${sheet.faces.url})`, "--figures": `url(${sheet.figures.url})` } as CSSProperties}>{children}</div>
    </PeopleContext.Provider>
  );
}

const pixelRatio = () => (typeof window === "undefined" ? 1 : window.devicePixelRatio || 1);

/** A face, with a ring in the colour of an answer when it is about one. Only
 *  ever decoration: the name beside it, or its button, says who it is. */
export function Face({ id, size = 32, stance }: { id: string; size?: number; stance?: string | null }) {
  const { sheet } = usePeople();
  const { optionColor, undecidedId } = useScenario();
  const inner = size - (stance === undefined ? 0 : 6);
  const look = faceWindow(sheet, id, inner, pixelRatio());
  const undecided = stance === undecidedId || stance === null;
  return (
    <span
      className={`lg-face${stance === undefined ? "" : undecided ? " lg-face--undecided" : " lg-face--ring"}`}
      aria-hidden="true"
      style={{ width: size, height: size, ...(stance && !undecided && { "--stance": optionColor(stance) } as CSSProperties) }}
    >
      <i style={{ width: inner, height: inner, ...look }} />
    </span>
  );
}

/** A little over the size they are in town, or the nearest that stays crisp. */
const figureTexel = () => crispTexel(1.5, pixelRatio());
export function figureSize(): { width: number; height: number } {
  const texel = figureTexel();
  return { width: FRAME_W * texel, height: FRAME_H * texel };
}

/** Somebody standing as they stand in town, on the ring of their answer. */
export function Standee({ id, stance }: { id: string; stance: string }) {
  const { sheet } = usePeople();
  const { optionColor, undecidedId } = useScenario();
  const texel = figureTexel();
  return (
    <span className={`lg-standee${stance === undecidedId ? " lg-standee--undecided" : ""}`} aria-hidden="true" style={{ "--stance": optionColor(stance), "--texel": `${texel}px` } as CSSProperties}>
      <i style={{ width: FRAME_W * texel, height: FRAME_H * texel, ...figureWindow(sheet, id, texel) }} />
    </span>
  );
}

/** Somebody's name in a sentence. As a `link` it follows them down the page. */
export function Who({ id, link = false }: { id: string; link?: boolean }) {
  const { person, following, follow } = usePeople();
  const p = person(id);
  if (!p || !link) return <span className="lg-who">{inOne(p?.name ?? id)}</span>;
  return (
    <button type="button" className="lg-who lg-who--link" aria-pressed={following === id} onClick={() => follow(following === id ? null : id)} title={`Follow ${p.name} through the page`}>
      {inOne(p.name)}
    </button>
  );
}

/** An answer: its ring, then its word. Never the colour alone. */
export function Answer({ id, children }: { id: string; children?: ReactNode }) {
  const { optionColor, optionLabel, undecidedId } = useScenario();
  const undecided = id === undecidedId;
  return (
    <span className={`lg-answer${undecided ? " lg-answer--undecided" : ""}`} style={undecided ? undefined : { "--stance": optionColor(id) } as CSSProperties}>
      {children ?? (undecided ? optionLabel(id).toLowerCase() : optionLabel(id))}
    </span>
  );
}

/** A sentence from the record, with its people and answers set as such.
 *  `link` is whoever the sentence is about: their name can be followed. */
export function Prose({ parts, link }: { parts: readonly Part[]; link?: string }) {
  return pieces(parts).map((p, i) => {
    if (typeof p === "string") return p;
    if ("who" in p) return <Who key={i} id={p.who} link={p.who === link} />;
    if ("answer" in p) return p.count ? <span key={i} className="lg-share">{p.count}<Answer id={p.answer} />{p.mark}</span> : <Answer key={i} id={p.answer} />;
    return <q key={i} className="lg-headline">{settled(marked(typeset(p.headline), p.stop ? "." : ""))}</q>;
  });
}
