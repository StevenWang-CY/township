/** Recap — the finished run, told by the run itself: a short article, set in
 *  columns the way a paper sets one. */
import { memo, useMemo } from "react";
import { typeset } from "../../../lib/story/cut";
import { named, settled } from "../model/lines";
import { usePeople } from "../usePeople";
import type { FinishedRun } from "./useFinishedRun";

interface Told { title: string | null; paragraphs: string[] }

/** The plain account ends with the figures. Here they have a table. */
const FIGURES = /^(?:The count, town by town\.|The vote was still on when it stopped\.|Where people stood when it stopped\.)/;

/** A "# Title" and paragraphs; the rest of markdown never occurs. "> notes"
 *  are left out: the only one there ever was is the notice this page ends with.
 *  Older runs open with somebody's percentage, as if a few dozen invented
 *  people were a poll. Those go untitled. */
export function readRecap(markdown: string): Told {
  const blocks = markdown.trim().split(/\n{2,}/).filter(Boolean);
  const title = blocks[0]?.startsWith("# ") ? blocks[0].slice(2).trim() : null;
  return {
    title: title?.includes("%") ? null : title,
    paragraphs: blocks.slice(title === null ? 0 : 1).filter((b) => !b.startsWith(">"))
      .map((b) => b.replace(/\*\*/g, "").replace(/\s+/g, " ").trim()).filter((b) => !FIGURES.test(b)),
  };
}

function Recap({ run }: { run: FinishedRun }) {
  const { all } = usePeople();
  const { title, paragraphs } = useMemo(() => readRecap(run.recap ?? ""), [run.recap]);
  const names = all.map((p) => p.name);
  if (paragraphs.length === 0) return null;
  return (
    <section className="ledger-section ledger-column" aria-labelledby="recap-title">
      <header className="lg-section-head">
        <h2 id="recap-title" tabIndex={-1} className="title">{title ? typeset(title) : "How it went"}</h2>
        <p className="lg-section-lede">The program wrote this when the run was over.</p>
      </header>
      <div className="lg-recap">
        {paragraphs.map((p, i) => <p key={i}>{settled(named(typeset(p), names))}</p>)}
      </div>
    </section>
  );
}

export default memo(Recap);
