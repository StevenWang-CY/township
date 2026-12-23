/**
 * SoundButton — hear the town, or not.
 *
 * Off until somebody presses it, and it remembers. One press brings the town
 * up gently, another lets it go. While it is on, pointing at the button or
 * coming to it by keyboard opens a small volume beside it: nothing plays by
 * being looked at, nothing moves to make room, and Escape puts it away.
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent } from "react";
import { useLayerStack } from "../hooks/useLayerStack";
import { OWN_CONTROL } from "../lib/sound/host";
import { useSound } from "../lib/sound/useSound";
import Icon from "./Icon";

interface SoundButtonProps {
  /** Show the word beside the glyph. It is always the control's name. */
  label?: boolean;
  /** Which side the volume opens on: over a bar at the foot of the page,
   *  under one at the head of it. */
  opens?: "above" | "below";
}

/** Time to get from the button to the slider, and to look after a tap. */
const LEAVE_MS = 260;
const TAP_MS = 3500;
/** Kept clear at the edge of a narrow screen, px. */
const EDGE = 8;

export default function SoundButton({ label = false, opens = "above" }: SoundButtonProps) {
  const { on, waiting, volume, toggle, setVolume } = useSound();
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const sheet = useRef<HTMLLabelElement>(null);
  const timer = useRef(0);
  const dismissed = useRef(false);

  const show = useCallback((forMs?: number) => {
    window.clearTimeout(timer.current);
    setOpen(true);
    if (forMs) timer.current = window.setTimeout(() => setOpen(false), forMs);
  }, []);
  const hide = useCallback((afterMs = 0) => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setOpen(false), afterMs);
  }, []);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const showing = open && on;
  useLayerStack(showing, () => {
    // Focus goes back to the button, which must not open it straight away.
    if (sheet.current?.contains(document.activeElement)) {
      dismissed.current = true;
      button.current?.focus();
    }
    hide();
  });
  useLayoutEffect(() => {
    const el = sheet.current;
    const left = el?.getBoundingClientRect().left ?? EDGE;
    if (el && left < EDGE) el.style.right = `${left - EDGE}px`;
  }, [showing]);

  const percent = Math.round(volume * 100);
  const heard = on && volume > 0;
  const words = !heard ? "Hear the town" : waiting ? "Sound starts with your first click" : "Turn the sound off";
  const mouse = (e: PointerEvent) => e.pointerType !== "touch";

  return (
    <div
      ref={root}
      className="sound"
      data-opens={opens}
      {...{ [OWN_CONTROL]: "" }}
      onPointerEnter={(e) => { if (mouse(e)) show(); }}
      onPointerLeave={(e) => { if (mouse(e) && !root.current?.querySelector(".sound-volume :focus-visible")) hide(LEAVE_MS); }}
      onFocus={(e) => {
        if (!dismissed.current && e.target.matches(":focus-visible")) show();
        dismissed.current = false;
      }}
      onBlur={(e) => { if (!root.current?.contains(e.relatedTarget)) hide(); }}
    >
      <button
        ref={button}
        type="button"
        className={`btn btn--quiet sound-button${label ? "" : " btn--icon"}`}
        aria-label="Sound"
        aria-pressed={heard}
        title={words}
        data-waiting={waiting || undefined}
        onClick={(e) => {
          toggle();
          // A finger has no hover: show the volume for a moment instead.
          if ((e.nativeEvent as globalThis.PointerEvent).pointerType === "touch") show(TAP_MS);
        }}
      >
        <Icon name={heard ? "sound" : "sound-off"} />
        {label && <span className="sound-word">Sound</span>}
      </button>
      {showing && (
        <label ref={sheet} className="sheet sheet--float sound-volume">
          <span>Volume</span>
          <input
            type="range" min={0} max={100} step={5} value={percent} aria-valuetext={`${percent}%`}
            style={{ "--at": `${percent}%` } as CSSProperties}
            onChange={(e) => setVolume(Number(e.target.value) / 100)}
            onPointerUp={(e) => { if (!mouse(e)) show(TAP_MS); }}
          />
        </label>
      )}
    </div>
  );
}
