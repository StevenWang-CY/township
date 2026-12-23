/**
 * Narrator — the one voice that is nobody's in town.
 *
 * A line under the picture before a talk and after it; and when the page
 * turns to a new day, the date, as large as it deserves. A story says when; a
 * live town says it as it goes.
 */
import { useEffect, useState } from "react";
import { usePlayback } from "../../demo/DemoPlayerContext";
import type { EngineView } from "../../demo/engine";
import type { TownScene } from "../../game/TownScene";
import type { Saying } from "../../game/town/Sayings";
import { typeset } from "../../lib/story/cut";
import { NEWS_SHARE } from "../../demo/score";
import { useLinger } from "./bits";
import { cutToFit, heading } from "./knit";

const captionOf = (v: EngineView) => v.caption;
/** The headline itself, for as long as the paper is out. */
const headlineOf = (v: EngineView) => {
  const p = v.placed;
  return p?.step.kind === "news" && v.time - p.start < p.step.ms * NEWS_SHARE ? p.step.headline : null;
};
const quietOf = (v: EngineView) => v.time === 0 && !v.playing;

/** What the town itself has to say, where there is no story. */
function useSaying(scene: TownScene | null): Saying | null {
  const [heard, setHeard] = useState<{ scene: TownScene; saying: Saying | null } | null>(null);
  useEffect(() => {
    if (!scene) return;
    const hear = (saying: Saying | null) => setHeard({ scene, saying });
    scene.events.on("saying", hear);
    return () => { scene.events.off("saying", hear); };
  }, [scene]);
  return heard?.scene === scene ? heard?.saying ?? null : null;
}

export default function Narrator({ scene }: { scene: TownScene | null }) {
  const live = useSaying(scene);
  const caption = usePlayback(captionOf, null);
  const headline = usePlayback(headlineOf, null);
  const paper = useLinger(headline ?? (live?.kind === "paper" ? live.text : null), 320);
  const waiting = usePlayback(quietOf, false);
  const { value, leaving } = useLinger(waiting ? null : caption ?? (live?.kind === "paper" ? null : live), 320);
  const kicker = value?.text ?? live?.line;
  if (paper.value) {
    return (
      <div key={paper.value} ref={cutToFit} className={`front-page${paper.leaving ? " leaving" : ""}`}>
        {kicker && <p className="front-page-kicker" role="status">{heading(typeset(kicker))}</p>}
        <p className="clipping">{heading(typeset(paper.value))}</p>
      </div>
    );
  }
  if (!value) return null;
  if (value.kind === "card") {
    return (
      <div key={value.id} className={`day-card${leaving ? " leaving" : ""}`} aria-hidden="true">
        <p className="day-card-date">{heading(typeset(value.text))}</p>
        {value.line && <p className="day-card-line">{heading(typeset(value.line))}</p>}
      </div>
    );
  }
  return (
    <p key={value.id} ref={cutToFit} className={`narration${leaving ? " leaving" : ""}`} role="status" aria-live="polite">{heading(typeset(value.text))}</p>
  );
}
