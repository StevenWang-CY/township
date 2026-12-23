/** Settings: a small sheet from the header, with the keys written down. */
import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useUserProfile } from "../context/UserProfileContext";
import { DEMO_MODE } from "../demo/demoMode";
import { useLayerStack } from "../hooks/useLayerStack";
import { appUrl } from "../lib/assetUrl";
import { useSound } from "../lib/sound/useSound";
import Icon from "./Icon";

const KEYS: ReadonlyArray<[string, string]> = DEMO_MODE
  ? [["Space", "Play or pause"], ["← →", "The scene before, the scene after"], ["F", "Hide the page, or show it"]]
  : [["W A S D", "Walk (or the arrows, or click the ground)"], ["E", "Talk to whoever is near, or see who is inside"], ["F", "Hide the page, or show it"]];

export default function HeaderSettings() {
  const { profile, preferences, clearProfile, setReadAloud, setReducedMotion, setHighContrast } = useUserProfile();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const box = useRef<HTMLDivElement>(null);
  useLayerStack(open, () => {
    setOpen(false);
    requestAnimationFrame(() => button.current?.focus());
  });
  useEffect(() => {
    if (!open) return;
    box.current?.querySelector("input")?.focus();
    const away = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    window.addEventListener("pointerdown", away);
    return () => window.removeEventListener("pointerdown", away);
  }, [open]);

  const sound = useSound();
  const reset = () => {
    if (!confirm(DEMO_MODE ? "Reset motion and contrast?" : "Start over as somebody new? Your name, your town, who you have met and your journal will all be forgotten.")) return;
    clearProfile();
    setOpen(false);
    if (!DEMO_MODE) navigate("/onboarding");
  };
  const rows: Array<[string, boolean, (on: boolean) => void]> = [
    ["Sound of the town", sound.on, (on) => (on ? sound.enable() : sound.disable())],
    ...(DEMO_MODE ? [] : [["Read replies aloud", preferences.readAloud, setReadAloud] as [string, boolean, (on: boolean) => void]]),
    ["Reduced motion", preferences.reducedMotion, setReducedMotion],
    ["High contrast", preferences.highContrast, setHighContrast],
  ];
  return (
    <div className="header-settings-wrapper" ref={box}>
      <button
        ref={button} type="button" className="header-icon-btn" title="Settings" aria-label="Settings"
        aria-expanded={open} aria-controls="header-settings-menu" aria-haspopup="dialog" onClick={() => setOpen((o) => !o)}
      ><Icon name="settings" /><span className="tool-name">Settings</span></button>
      {open && (
        <div
          id="header-settings-menu" className="header-settings-menu" role="dialog" aria-label="Settings"
          onBlur={(e) => { if (e.relatedTarget && !box.current?.contains(e.relatedTarget)) setOpen(false); }}
        >
          <h2 className="header-settings-title">Settings</h2>
          {rows.map(([label, on, set]) => (
            <label key={label} className="header-settings-row">
              <span>{label}</span>
              <input type="checkbox" checked={on} onChange={(e) => set(e.target.checked)} />
            </label>
          ))}
          <dl className="header-settings-keys">{KEYS.map(([k, what]) => <div key={k} style={{ display: "contents" }}><dt>{k}</dt><dd>{what}</dd></div>)}</dl>
          {profile
            ? <button type="button" className="btn header-settings-reset" onClick={reset}>{DEMO_MODE ? "Reset motion and contrast" : "Start over as somebody new"}</button>
            : <button type="button" className="btn header-settings-reset" onClick={() => { setOpen(false); navigate("/onboarding"); }}>Move into town</button>}
          <p className="where header-settings-credits"><a href={appUrl("legal/THIRD_PARTY_NOTICES.md")} target="_blank" rel="noreferrer">Credits and licenses</a></p>
        </div>
      )}
    </div>
  );
}
