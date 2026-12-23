/**
 * host: the little that the sound needs from a browser, in one place, so the
 * rules about when it may be heard can be tested without one.
 */
export interface Host {
  /** A new audio context, or null where there is no such thing. */
  context(): AudioContext | null;
  worker?(): Worker;
  /** The remembered choice. */
  load(): string | null;
  save(text: string): void;
  hidden(): boolean;
  /** Has the visitor touched the page? Until then no browser makes a sound. */
  touched(): boolean;
  /** Told of every click, tap and key, except on the sound button itself. */
  onGesture(fn: () => void): void;
  /** Told when the tab is hidden or shown. */
  onVisibility(fn: () => void): void;
  /** Call back in `seconds`. Returns a way to call it off. */
  after(seconds: number, fn: () => void): () => void;
}

const KEY = "township-sound";
/** Marks controls that start the sound themselves. */
export const OWN_CONTROL = "data-sound-control";

type Vendor = typeof globalThis & { webkitAudioContext?: typeof AudioContext };

export const browser: Host = {
  context() {
    const Context = globalThis.AudioContext ?? (globalThis as Vendor).webkitAudioContext;
    try {
      return Context ? new Context({ latencyHint: "balanced" }) : null;
    } catch {
      return null;
    }
  },
  worker: () => new Worker(new URL("./maker.worker.ts", import.meta.url), { type: "module" }),
  load() {
    try { return localStorage.getItem(KEY); } catch { return null; }
  },
  save(text) {
    try { localStorage.setItem(KEY, text); } catch { /* private window: remembered until it closes */ }
  },
  hidden: () => typeof document !== "undefined" && document.hidden,
  touched: () => typeof navigator !== "undefined" && (navigator.userActivation?.hasBeenActive ?? true),
  onGesture(fn) {
    if (typeof window === "undefined") return;
    const heard = (e: Event) => {
      if (!(e.target instanceof Element && e.target.closest(`[${OWN_CONTROL}]`))) fn();
    };
    for (const type of ["pointerup", "touchend", "click", "keydown"]) window.addEventListener(type, heard, { capture: true, passive: true });
  },
  onVisibility(fn) {
    if (typeof document !== "undefined") document.addEventListener("visibilitychange", fn);
  },
  after(seconds, fn) {
    const id = setTimeout(fn, seconds * 1000);
    return () => clearTimeout(id);
  },
};
