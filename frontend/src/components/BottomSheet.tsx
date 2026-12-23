/* ── BottomSheet ─────────────────────────────────────────────
 * A phone-width host for side panels: a sheet docked to the bottom of its
 * container with a drag handle and three snap heights (peek, half, tall).
 * Drag with a finger or pointer, tap the handle to cycle, arrow keys on
 * the handle to step. Instant under reduced motion.
 * ─────────────────────────────────────────────────────────── */

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useMediaQuery } from "../lib/breakpoints";

export type SheetSnap = 0 | 1 | 2;

interface BottomSheetProps {
  children: ReactNode;
  /** Snap heights in CSS lengths: peek, half, tall. */
  snaps?: [string, string, string];
  initial?: SheetSnap;
  label: string;
  /** Called after the sheet settles on a snap. */
  onSnap?: (snap: SheetSnap) => void;
  /** How much of its container the settled sheet covers, in pixels. */
  onHeight?: (px: number) => void;
  /** Something new to read: a sheet that is only peeking comes up for it. */
  raiseFor?: string | null;
  className?: string;
}

const DEFAULT_SNAPS: [string, string, string] = ["132px", "54%", "94%"];
/** A low window, or a page enlarged to twice its size: the name and the hour
 *  are enough to pull it up by, and the picture needs the room. */
const LOW = "(height < 560px)";
const LOW_SNAPS: [string, string, string] = ["80px", "80%", "94%"];
/** A phone on its side has them on one line (page.css). */
const SIDEWAYS = "(orientation: landscape) and (height < 500px)";
const SIDEWAYS_SNAPS: [string, string, string] = ["58px", "80%", "94%"];
/** Where the hour and what is left of the campaign take a line each. */
const NARROW = "(width < 360px)";
const NARROW_SNAPS: [string, string, string] = ["146px", "54%", "94%"];

function reducedMotion(): boolean {
  try {
    return document.documentElement.hasAttribute("data-reduced-motion") || window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch { return false; }
}

export default function BottomSheet({ children, snaps: given, initial = 0, label, onSnap, onHeight, raiseFor = null, className }: BottomSheetProps) {
  const low = useMediaQuery(LOW);
  const narrow = useMediaQuery(NARROW);
  const sideways = useMediaQuery(SIDEWAYS);
  const snaps = given ?? (sideways ? SIDEWAYS_SNAPS : low ? LOW_SNAPS : narrow ? NARROW_SNAPS : DEFAULT_SNAPS);
  const [snap, setSnap] = useState<SheetSnap>(initial);
  const [dragHeight, setDragHeight] = useState<number | null>(null);
  const sheetRef = useRef<HTMLElement>(null);
  const drag = useRef<{ startY: number; startH: number; moved: boolean } | null>(null);
  const suppressClick = useRef(false);

  const settle = useCallback((next: SheetSnap) => {
    setSnap(next);
    setDragHeight(null);
    onSnap?.(next);
  }, [onSnap]);

  const [raised, setRaised] = useState<string | null>(null);
  if (raiseFor !== raised) {
    setRaised(raiseFor);
    if (raiseFor !== null && snap === 0) setSnap(1);
  }

  const snapPx = useCallback((): number[] => {
    const host = sheetRef.current?.parentElement;
    const hostH = host?.clientHeight ?? window.innerHeight;
    return snaps.map((s) => (s.endsWith("%") ? (parseFloat(s) / 100) * hostH : parseFloat(s)));
  }, [snaps]);

  const onPointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0) return;
    const el = sheetRef.current;
    if (!el) return;
    suppressClick.current = false;
    drag.current = { startY: e.clientY, startH: el.getBoundingClientRect().height, moved: false };
    (e.currentTarget as HTMLButtonElement).setPointerCapture(e.pointerId);
  };
  const onPointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (!drag.current) return;
    const dy = drag.current.startY - e.clientY;
    if (Math.abs(dy) > 4) drag.current.moved = true;
    const [lo, , hi] = snapPx();
    setDragHeight(Math.max(lo * 0.6, Math.min(hi * 1.02, drag.current.startH + dy)));
  };
  const onPointerUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    const d = drag.current;
    drag.current = null;
    try { (e.currentTarget as HTMLButtonElement).releasePointerCapture(e.pointerId); } catch { /* ignore */ }
    if (!d) return;
    // Native click owns activation, including Enter, Space and AT clicks.
    if (!d.moved) { setDragHeight(null); return; }
    suppressClick.current = true;
    const h = sheetRef.current?.getBoundingClientRect().height ?? 0;
    const px = snapPx();
    let best: SheetSnap = 0;
    px.forEach((p, i) => { if (Math.abs(p - h) < Math.abs(px[best] - h)) best = i as SheetSnap; });
    settle(best);
  };
  const onPointerCancel = () => {
    drag.current = null;
    suppressClick.current = true;
    setDragHeight(null);
  };

  // The picture above keeps its subject clear of the sheet.
  useEffect(() => {
    if (!onHeight) return;
    const tell = () => onHeight(Math.round(snapPx()[snap]));
    tell();
    window.addEventListener("resize", tell);
    return () => window.removeEventListener("resize", tell);
  }, [onHeight, snap, snapPx]);

  useEffect(() => {
    // Escape from anywhere inside the sheet drops it back to the peek.
    const el = sheetRef.current;
    if (!el) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape" && snap !== 0) { e.stopPropagation(); settle(0); } };
    el.addEventListener("keydown", onKey);
    return () => el.removeEventListener("keydown", onKey);
  }, [snap, settle]);

  const height = dragHeight != null ? `${dragHeight}px` : snaps[snap];
  const style: React.CSSProperties = {
    height,
    transition: dragHeight != null || reducedMotion() ? "none" : `height var(--duration-slow) var(--ease-out-soft)`,
  };

  return (
    <section ref={sheetRef} className={`bottom-sheet bottom-sheet--snap-${snap}${className ? ` ${className}` : ""}`} style={style} aria-label={label}>
      <button
        type="button"
        className="bottom-sheet-handle"
        aria-label={["Open the page", "Open the page all the way", "Fold the page down"][snap]}
        aria-expanded={snap !== 0}
        onClick={(e) => {
          if (suppressClick.current && e.detail !== 0) { suppressClick.current = false; return; }
          suppressClick.current = false;
          settle(((snap + 1) % 3) as SheetSnap);
        }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerCancel}
        onKeyDown={(e) => {
          if (e.key === "ArrowUp") { e.preventDefault(); settle(Math.min(2, snap + 1) as SheetSnap); }
          if (e.key === "ArrowDown") { e.preventDefault(); settle(Math.max(0, snap - 1) as SheetSnap); }
        }}
      >
        <span className="bottom-sheet-grip" aria-hidden="true" />
      </button>
      <div
        className="bottom-sheet-body"
        onFocusCapture={() => { if (snap === 0) settle(1); }}
        onClickCapture={(event) => {
          if (snap === 0 && event.target instanceof Element && event.target.closest('[role="tab"]')) settle(1);
        }}
      >{children}</div>
    </section>
  );
}
