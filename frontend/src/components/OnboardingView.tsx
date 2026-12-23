/**
 * OnboardingView — arriving in town.
 *
 * One page. On one side is you, trying on a face and a set of clothes in
 * front of the town you picked; on the other is what the residents will be
 * told about you. Only a name is needed. Nothing here is a poll, and the page
 * says so.
 */
import { useEffect, useMemo, useState, type CSSProperties, type FormEvent } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useUserProfile } from "../context/UserProfileContext";
import { DEMO_MODE } from "../demo/demoMode";
import { reducedMotion } from "../lib/motion";
import { useScenario } from "../hooks/useScenario";
import { appUrl } from "../lib/assetUrl";
import type { TownId } from "../types/messages";
import { ACROSS, settled } from "./dashboard/model/lines";
import { plainly } from "./atlas/words";
import Wardrobe, { OUTFITS, PORTRAITS, type OutfitId, type PortraitNumber } from "./person/Wardrobe";
import "./person/person.css";
import "./person/arriving.css";

const TOPICS_MAX = 6;
/** Long enough to see yourself walk in. */
const LEAVE_MS = 620;

function initialsFor(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.charAt(0))
    .join("")
    .toUpperCase() || "TR";
}

function idFor(name: string): string {
  const slug = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 32);
  return `player-${slug || "resident"}`;
}

export default function OnboardingView() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { profile, setProfile } = useUserProfile();
  const scen = useScenario();
  const { towns } = scen.scenario;

  // Somebody who already lives here finds the page as they left it. The
  // hosted replay has a guest, not a resident.
  const [was] = useState(() => (DEMO_MODE ? null : profile));
  const [name, setName] = useState(was?.name ?? "");
  const [town, setTown] = useState<TownId>(() => (
    [searchParams.get("town"), was?.town].find((id) => id && towns.some((t) => t.id === id)) ?? towns[0].id
  ));
  const [stance, setStance] = useState(() => (was && scen.stanceIds.includes(was.politicalLeaning) ? was.politicalLeaning : scen.undecidedId));
  const [concerns, setConcerns] = useState(was?.topConcerns.join(", ") ?? "");
  const [perspective, setPerspective] = useState(was?.personality ?? "");
  const [portrait, setPortrait] = useState<PortraitNumber>(() => PORTRAITS.find((n) => was?.spriteKey === `char-player-${n}`) ?? 1);
  const [outfit, setOutfit] = useState<OutfitId>(() => OUTFITS.find((o) => o.id === was?.outfitKey)?.id ?? "casual");
  const [state, setState] = useState<"writing" | "leaving" | "refused">("writing");

  const stances = useMemo(() => [
    { id: scen.undecidedId, label: scen.optionName(scen.undecidedId), color: null },
    ...scen.scenario.options.map((o) => ({ id: o.id, label: o.name || o.label, color: o.color })),
  ], [scen]);

  // The town is most of what there is to download. Fetch it while they write.
  useEffect(() => { void import("./TownView"); }, []);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const cleanName = name.trim();
    if (!cleanName || state === "leaving") return;
    setState("leaving");
    try {
      await setProfile({
        name: cleanName,
        town,
        politicalLeaning: stance,
        topConcerns: concerns.split(",").map((item) => item.trim()).filter(Boolean).slice(0, TOPICS_MAX),
        personality: perspective.trim(),
        initials: initialsFor(cleanName),
        color: scen.townMeta(town).color,
        agentId: idFor(cleanName),
        spriteKey: `char-player-${portrait}`,
        outfitKey: outfit,
      });
    } catch {
      return setState("refused");
    }
    window.setTimeout(() => navigate(`/town/${town}`), reducedMotion() ? 0 : LEAVE_MS);
  };

  return (
    <form className="arriving" onSubmit={submit} aria-labelledby="arriving-title">
      <header className="arriving-head">
        <h1 id="arriving-title" className="title title--lg">A new neighbor</h1>
        <p className="prose">{settled("Tell the town who you are. The residents will know it when you talk to them.", ACROSS)}</p>
      </header>

      <Wardrobe town={town} portrait={portrait} outfit={outfit} onPortrait={setPortrait} onOutfit={setOutfit} leaving={state === "leaving"} />

      <div className="arriving-words">
        <label className="field" htmlFor="arrive-name">
          <span>Your name</span>
          <input id="arrive-name" className="input input--words" name="name" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" maxLength={80} required />
        </label>

        <fieldset>
          <legend>Your town</legend>
          <div className="arriving-towns">
            {towns.map(({ id }) => {
              const meta = scen.townMeta(id);
              return (
                <label key={id} className="town-choice">
                  <input type="radio" name="town" value={id} checked={town === id} onChange={() => setTown(id)} />
                  <span className="town-choice-picture" style={meta.postcardPath ? { backgroundImage: `url("${appUrl(meta.postcardPath)}")` } : undefined} />
                  <span className="town-choice-words">
                    <strong>{meta.name}</strong>
                    {meta.tagline && <span className="where">{meta.tagline}</span>}
                  </span>
                </label>
              );
            })}
          </div>
        </fieldset>

        <fieldset>
          <legend>Where you stand</legend>
          <p className="prose arriving-question">{settled(plainly(scen.question), ACROSS)}</p>
          <div className="arriving-stances">
            {stances.map((s) => (
              <label key={s.id}>
                <input type="radio" name="stance" value={s.id} checked={stance === s.id} onChange={() => setStance(s.id)} />
                <span className={`stance${s.color ? "" : " stance--undecided"}`} style={s.color ? { "--stance": s.color } as CSSProperties : undefined}>{s.label}</span>
              </label>
            ))}
          </div>
        </fieldset>

        <label className="field" htmlFor="arrive-concerns">
          <span>What do you care about?</span>
          <input
            id="arrive-concerns" className="input input--words" value={concerns} onChange={(e) => setConcerns(e.target.value)} maxLength={180}
            placeholder="The river, school buses, rent" aria-describedby="arrive-concerns-hint"
          />
          <small id="arrive-concerns-hint">{settled("If you like: up to six things, with commas between them.")}</small>
        </label>

        <label className="field" htmlFor="arrive-context">
          <span>In your own words</span>
          <textarea
            id="arrive-context" className="input input--words" value={perspective} onChange={(e) => setPerspective(e.target.value)} rows={3} maxLength={240}
            placeholder="I drive across the bridge every morning, and I want to hear both sides." aria-describedby="arrive-context-hint"
          />
          <small id="arrive-context-hint">{settled("If you like. Your character goes by it when you let them do the talking.")}</small>
        </label>

        <footer>
          <button className="btn btn--primary arriving-enter" type="submit" disabled={state === "leaving"}>Move to {scen.townMeta(town).short}</button>
          <p className="where">{settled("This is not a poll. What you write is kept in this browser and told to residents when you talk to them.", ACROSS)}</p>
          {state === "refused" && <p className="arriving-refused" role="alert">This browser would not keep your details, so nobody could remember you. A private window often does that; try an ordinary one.</p>}
        </footer>
      </div>
    </form>
  );
}
