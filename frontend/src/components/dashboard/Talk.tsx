/**
 * Talk — what people talked about.
 *
 * One row per subject: how many conversations it filled, how people put it,
 * and the faces of those who changed their minds over it. What a town talks
 * about most is not always what moves it.
 */
import { memo, useMemo } from "react";
import { useEngine } from "../../demo/DemoPlayerContext";
import { useScenario } from "../../hooks/useScenario";
import type { MindChange } from "../../lib/selectors";
import { typeset } from "../../lib/story/cut";
import { list } from "../../lib/story/words";
import type { Conversation, ScenarioData } from "../../types/messages";
import { count, some, times } from "./model/counting";
import { inOne, settled } from "./model/lines";
import { subjectsOf, type Issue } from "./model/talk";
import { Face, Who } from "./people";
import { usePeople } from "./usePeople";

/** A live town remembers this many conversations; a recording, all of them. */
const LIVE_KEEPS = 200;

interface TalkProps { talks: Conversation[]; changes: MindChange[]; stances: Record<string, string>; whole?: boolean }

function Talk({ talks, changes, stances, whole: kept = false }: TalkProps) {
  const { scenario } = useScenario();
  const { person, following } = usePeople();
  const whole = useEngine() !== null || kept || talks.length < LIVE_KEEPS;
  // The package lists its issues; older bootstraps leave them out. Without
  // them nobody can say which subject a change of mind was over.
  const issues = (scenario as ScenarioData & { issues?: Issue[] }).issues;
  const known = (issues?.length ?? 0) > 0;
  const heard = useMemo(() => (following ? talks.filter((t) => t.participants.includes(following)) : talks), [talks, following]);
  const subjects = useMemo(() => subjectsOf(heard, following ? changes.filter((c) => c.agentId === following) : changes, issues ?? []), [heard, changes, issues, following]);
  if (subjects.length === 0) return null;
  const most = Math.max(...subjects.map((s) => s.talks));
  const who = person(following);
  const loudest = subjects.filter((s) => s.id !== "other" && s.loudest).sort((a, b) => (b.loudest?.talks ?? 0) - (a.loudest?.talks ?? 0))[0];

  return (
    <section className="ledger-section ledger-column" aria-labelledby="talk-title">
      <header className="lg-section-head">
        <h2 id="talk-title" tabIndex={-1} className="title">What they talked about</h2>
        <p className="lg-section-lede">
          {who ? `${inOne(who.name)} ${whole ? `had ${some(heard.length, "conversation")}` : `${who.plural ? "were" : "was"} in ${count(heard.length)} of the latest conversations`}, on ${subjects.length === 1 ? "this subject" : "these subjects"}.`
            : loudest?.loudest && <><Who id={loudest.loudest.id} /> talked about {lower(loudest.label)} {times(loudest.loudest.talks)}, and nobody talked about anything more often. {whole ? "The record holds" : "These are the latest"} {`${heard.length.toLocaleString("en-US")}\u00a0conversations.`}</>}
        </p>
      </header>
      <table className="lg-talk">
        <thead>
          <tr><th scope="col">Subject</th><th scope="col">Conversations</th>{known && <th scope="col">{who ? "Changed their mind over it" : "Changed their minds over it"}</th>}</tr>
        </thead>
        <tbody>
          {subjects.map((s) => (
            <tr key={s.id} className={s.id === "other" ? "lg-talk-other" : undefined}>
              <th scope="row">
                <span className="lg-talk-subject">{typeset(s.label.charAt(0).toUpperCase() + s.label.slice(1))}</span>
                {s.phrases.length > 1 && <span className="lg-talk-phrases">{settled(s.phrases.slice(0, 3).map(typeset).join(", "))}</span>}
              </th>
              <td className="lg-talk-count"><span className="lg-talk-bar" style={{ width: `${(s.talks / most) * 100}%` }} /><span className="num">{s.talks}</span></td>
              {known && (
                <td className="lg-talk-moved">
                  {s.moved.length > 0 ? (
                    <>
                      <span className="sr-only">{list(s.moved.map((id) => person(id)?.name ?? id))}</span>
                      {s.moved.slice(0, 7).map((id) => <Face key={id} id={id} size={28} stance={stances[id]} />)}
                      {s.moved.length > 7 && <span className="lg-talk-more" aria-hidden="true">and {count(s.moved.length - 7)} more</span>}
                    </>
                  // Of the leftovers nobody can say so: no change of mind cites them.
                  ) : !who && s.id !== "other" && <span className="lg-talk-none">nobody</span>}
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

/** "Healthcare and the ACA" inside a sentence keeps its own capitals. */
function lower(label: string): string {
  return /^[A-Z][a-z]/.test(label) ? label.charAt(0).toLowerCase() + label.slice(1) : label;
}

export default memo(Talk);
