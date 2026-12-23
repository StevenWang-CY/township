/**
 * Diary — who you met, with a line each of you said.
 *
 * One paragraph to a conversation, latest first, under the day it happened.
 * Everything in quotation marks was said, whole sentences only; the rest of
 * the talk is one press away. The hosted replay has nobody to remember, and
 * says so.
 */
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { useUserProfile } from "../../context/UserProfileContext";
import { DEMO_MODE, REPO_URL } from "../../demo/demoMode";
import { useLayerStack } from "../../hooks/useLayerStack";
import { useScenario } from "../../hooks/useScenario";
import { playerCapabilityHeaders, registerPlayerCapability } from "../../lib/playerCapability";
import { quoted, typeset } from "../../lib/story/cut";
import { displayNames } from "../../lib/story/names";
import type { JournalEntry } from "../../types/messages";
import Icon from "../Icon";
import Portrait from "../Portrait";
import { knit } from "../town/knit";
import Exchange from "./Exchange";
import { dayOf, timeOf, worthKeeping } from "./journalPages";
import { partingLine } from "./meetingWords";
import { useDialogFocus } from "./useDialogFocus";
import "./person.css";
import "./chat.css";
import "./diary.css";

function Entry({ entry }: { entry: JournalEntry }) {
  const { townMeta } = useScenario();
  const [open, setOpen] = useState(false);
  const id = useId();
  const who = useMemo(() => {
    const name = displayNames([{ id: entry.agent_id, name: entry.agent_name || entry.agent_id.replace(/-/g, " "), town: entry.town ?? "" }])[entry.agent_id];
    return { ...name, short: typeset(name.short), full: typeset(name.full) };
  }, [entry]);
  const kept = useMemo(() => worthKeeping(entry.transcript), [entry]);
  // One short answer is all there on the page already.
  const more = entry.transcript.length > 2 || entry.transcript.some((m) => m.role === "agent" && m.content.length > (kept?.theirs?.length ?? 0) + 24);
  const parting = partingLine(entry.trust_before ?? 0, entry.trust_after ?? 0, who);
  const lines = entry.transcript.map((m, i) => ({ id: `${id}-${i}`, role: m.role === "user" ? "user" as const : "agent" as const, content: m.content }));
  return (
    <article className="diary-entry">
      <Portrait agentId={entry.agent_id} size={44} />
      <div>
        <h4 className="diary-who">{who.full}</h4>
        <p className="where">{[entry.town && townMeta(entry.town).short, timeOf(entry.created_at)].filter(Boolean).join(", ")}</p>
        <p className="diary-words">
          {kept?.yours && <>You {kept.yours.endsWith("?") ? "asked" : "said"}, {knit(quoted(kept.yours))} </>}
          {kept?.theirs && <>{who.short} told you, {knit(quoted(kept.theirs))} </>}
          {parting}
        </p>
        {more && (
          <button type="button" className="person-link diary-more" aria-expanded={open} aria-controls={id} onClick={() => setOpen((v) => !v)}>
            {open ? "Fold it away" : "Read the whole conversation"}
          </button>
        )}
        <div id={id} hidden={!open}>{open && <Exchange lines={lines} agentId={entry.agent_id} name={who.short} />}</div>
      </div>
    </article>
  );
}

/** Every page with words on it, the latest first. */
async function pagesOf(playerId: string, signal: AbortSignal): Promise<JournalEntry[]> {
  if (!await registerPlayerCapability(playerId, signal)) throw new Error("no access");
  const res = await fetch(`/api/journal/${encodeURIComponent(playerId)}`, { headers: playerCapabilityHeaders(), signal });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const { entries } = await res.json() as { entries?: JournalEntry[] };
  return (entries ?? []).filter((e) => e.transcript.length > 0).reverse();
}

function Note({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="diary-note">
      <p className="title title--sm">{title}</p>
      {children}
    </div>
  );
}

export default function Diary({ onClose }: { onClose: () => void }) {
  const { profile } = useUserProfile();
  const playerId = DEMO_MODE ? undefined : profile?.playerId;
  const [pages, setPages] = useState<JournalEntry[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const panel = useRef<HTMLElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  useDialogFocus(true, panel, close);
  useLayerStack(true, onClose);

  useEffect(() => {
    if (!playerId) return;
    const life = new AbortController();
    pagesOf(playerId, life.signal).then(setPages, () => { if (!life.signal.aborted) setFailed(true); });
    return () => life.abort();
  }, [playerId, attempt]);
  const again = () => {
    setFailed(false);
    setAttempt((n) => n + 1);
  };

  const now = new Date();
  return (
    <>
      <button type="button" className="diary-scrim" tabIndex={-1} aria-label="Close the journal" onClick={onClose} />
      <aside ref={panel} id="journal-panel" className="diary" role="dialog" aria-modal="true" aria-labelledby="journal-title" tabIndex={-1}>
        <header>
          <h2 id="journal-title" className="title">Journal</h2>
          <button ref={close} type="button" className="btn btn--quiet btn--icon" onClick={onClose} aria-label="Close the journal"><Icon name="close" /></button>
        </header>

        {DEMO_MODE ? (
          <Note title="A recording keeps no journal">
            <p>Everybody here is a recording, so there is nobody to talk to and nothing about you to write down. In a town of your own, each conversation leaves a page.</p>
            <a className="person-link" href={REPO_URL} target="_blank" rel="noreferrer">Run Township on your own computer</a>
          </Note>
        ) : failed ? (
          <div role="alert">
            <Note title="Your journal would not open">
              <p>It is kept by the town’s server, which did not answer. Nothing in it is lost.</p>
              <button type="button" className="btn" onClick={again}>Try again</button>
            </Note>
          </div>
        ) : !playerId || pages?.length === 0 ? (
          <Note title="The first page is empty">
            <p>Talk with somebody in town, and what you both said will be written here.</p>
          </Note>
        ) : pages === null ? (
          <p className="diary-note" role="status">Finding your page…</p>
        ) : pages.map((entry, i) => {
          const day = dayOf(entry.created_at, now);
          return (
            <section key={`${entry.created_at}-${entry.agent_id}`}>
              {(i === 0 || dayOf(pages[i - 1].created_at, now) !== day) && <h3 className="diary-day">{day}</h3>}
              <Entry entry={entry} />
            </section>
          );
        })}
      </aside>
    </>
  );
}
