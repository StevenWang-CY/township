/**
 * PlanSheet — a campaign, planned in a sentence.
 *
 * "A campaign of 21 days, to the morning after the vote." Opens over the strip
 * from anywhere, because that is where a run is started, watched and stopped.
 */
import { useEffect, useRef, useState, type FormEvent } from "react";
import { useScenario } from "../../hooks/useScenario";
import type { StartRequest } from "../../hooks/useSimulation";
import { useLayerStack } from "../../hooks/useLayerStack";
import { formatDate } from "../../lib/calendar";
import type { FinishedRun } from "../dashboard/live/useFinishedRun";

const MOST_DAYS = 120;
/** These cost nothing per word, so there is nothing to cap. */
const UNMETERED = ["mock", "claude-cli", "ollama", "lmstudio"];

interface PlanProps {
  provider?: string;
  busy: boolean;
  /** A campaign that stopped before its time and can go on. */
  unfinished: FinishedRun | null;
  onStart: (body: StartRequest) => Promise<unknown>;
}

/** "Go on with day 7" */
export const goOnWith = (run: FinishedRun): string => (run.days ? `Go on with day ${run.days + 1}` : "Go on where it stopped");

const DAY_MS = 86_400_000;
const later = (iso: string, days: number): string => new Date(Date.parse(`${iso}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);

export default function PlanSheet(props: PlanProps) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  useLayerStack(open, () => { setOpen(false); button.current?.focus(); });
  useEffect(() => {
    if (!open) return;
    // A phone would lay its keyboard over the sheet before anybody had read it.
    box.current?.querySelector<HTMLElement>(matchMedia("(pointer: coarse)").matches ? "form" : "input")?.focus();
    const away = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    window.addEventListener("pointerdown", away);
    return () => window.removeEventListener("pointerdown", away);
  }, [open]);
  return (
    <div className="plan" ref={box}>
      <button ref={button} type="button" className="btn btn--quiet" aria-haspopup="dialog" aria-expanded={open} aria-controls="plan-sheet" onClick={() => setOpen((o) => !o)}>Plan a campaign</button>
      {open && <Plan {...props} onStart={async (body) => { if (await props.onStart(body)) setOpen(false); }} />}
    </div>
  );
}

function Plan({ provider, busy, unfinished, onStart }: PlanProps) {
  const { scenario } = useScenario();
  const campaign = scenario.campaign;
  /** Days up to and including the vote. */
  const whole = Math.max(1, (campaign?.days ?? 2) - 1);
  const [days, setDays] = useState(String(whole));
  const [night, setNight] = useState(false);
  const [cap, setCap] = useState("");
  if (!campaign) return null;
  const wanted = Math.min(MOST_DAYS, Math.max(1, Math.round(Number(days)) || whole));
  const metered = provider != null && !UNMETERED.includes(provider);
  const date = (iso: string) => formatDate(iso, { weekday: "long", month: "long" });

  const start = (resume?: string) => {
    const most = Number(cap);
    void onStart({
      preset: "campaign", days: wanted,
      ...(night && wanted >= whole && { until_election: true }),
      ...(metered && most > 0 && { budget_usd: most }),
      ...(resume && { resume }),
    });
  };
  return (
    <form id="plan-sheet" className="sheet sheet--float plan-sheet" role="dialog" aria-label="Plan a campaign" tabIndex={-1} onSubmit={(e: FormEvent) => { e.preventDefault(); start(); }}>
      <p>A campaign of <input className="input" type="number" inputMode="numeric" aria-label="Days" min={1} max={MOST_DAYS} value={days} onChange={(e) => setDays(e.target.value)} /> {wanted === 1 ? "day" : "days"}</p>
      {wanted >= whole && (
        <p>to <select className="input" aria-label="Until" value={night ? "night" : "morning"} onChange={(e) => setNight(e.target.value === "night")}>
          <option value="morning">the morning after the vote</option>
          <option value="night">the night of the vote</option>
        </select></p>
      )}
      {metered && <p>for at most $ <input className="input" type="number" inputMode="decimal" aria-label="Spend at most, in dollars" min={0} step="0.5" placeholder="any" value={cap} onChange={(e) => setCap(e.target.value)} /></p>}
      <p className="where">
        {wanted >= whole ? `People vote on ${date(campaign.election_date)}.` : `It starts on ${date(campaign.start_date)} and stops on ${date(later(campaign.start_date, wanted - 1))}, before anybody votes.`}
      </p>
      <div className="plan-go">
        <button type="submit" className="btn btn--primary" disabled={busy}>{busy ? "Starting…" : "Start the campaign"}</button>
        {unfinished && <button type="button" className="btn btn--quiet" disabled={busy} onClick={() => start(unfinished.id)}>{goOnWith(unfinished)}</button>}
      </div>
    </form>
  );
}
