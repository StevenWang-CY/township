/* ── ProvenanceChip ──────────────────────────────────────────
 * Header chip saying what the viewer is looking at: a recorded replay (with
 * a popover explaining the artifact and a link to the repo) or the live
 * connection state. The recorded note is always in the accessibility tree.
 * ─────────────────────────────────────────────────────────── */

import { useEffect, useRef, useState } from "react";
import { DEMO_MODE, REPO_URL } from "../demo/demoMode";
import Icon from "./Icon";
import { useLayerStack } from "../hooks/useLayerStack";

interface ProvenanceChipProps {
  connected: boolean;
}

export default function ProvenanceChip({ connected }: ProvenanceChipProps) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  useLayerStack(open, () => {
    setOpen(false);
    triggerRef.current?.focus();
  });

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener("pointerdown", onPointerDown);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown);
    };
  }, [open]);

  if (!DEMO_MODE) {
    return (
      <div
        className={`provenance-chip provenance-chip--${connected ? "live" : "offline"}`}
        title={connected ? "The town’s server is running" : "The town’s server is not answering. This page keeps trying."}
      >
        <span className="provenance-dot" aria-hidden="true" />
        <span>{connected ? "Connected" : "Offline"}</span>
      </div>
    );
  }

  return (
    <div className="provenance" role="note" ref={wrapRef}>
      <button
        ref={triggerRef}
        type="button"
        className="provenance-chip provenance-chip--recorded"
        aria-expanded={open}
        aria-controls="provenance-note"
        onClick={() => setOpen((o) => !o)}
        title="What you are watching"
      >
        <span className="provenance-dot" aria-hidden="true" />
        <span>A recording</span>
        <Icon name="chevron-down" size={12} className="provenance-caret" />
      </button>
      <span className="sr-only">
        You are watching a recording of a simulation.
      </span>
      {open && (
        <div id="provenance-note" className="provenance-popover">
          <p>
            You are watching a <strong>recording</strong> of a simulation. The residents talked it over once, and
            it plays the same way every time. Nothing you do here leaves your browser.
          </p>
          <a href={REPO_URL} target="_blank" rel="noreferrer" className="provenance-link">
            <Icon name="star" size={13} /> Township on GitHub
          </a>
        </div>
      )}
    </div>
  );
}
