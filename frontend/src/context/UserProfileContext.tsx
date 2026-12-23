import { createContext, useContext, useState, useEffect, type ReactNode } from "react";
import type { TownId, PoliticalRegistration } from "../types/messages";
import { DEMO_MODE } from "../demo/demoMode";
import { useScenarioContext } from "./ScenarioContext";
import { forgetPlayer, preparePlayerCapability } from "../lib/playerCapability";

/* ── User Profile Types ───────────────────────────────────────── */

export interface UserProfile {
  name: string;
  town: TownId;
  politicalLeaning: PoliticalRegistration;
  topConcerns: string[];
  personality: string;
  initials: string;
  color: string;
  agentId: string;
  /** How they look: one of the portraits, and an outfit. */
  spriteKey?: string;
  outfitKey?: string;
  /** Replies are read out as they come. */
  readAloud?: boolean;
  reducedMotion?: boolean;
  highContrast?: boolean;
  /** Residents this visitor has exchanged words with. */
  metAgents?: string[];
  playerId?: string;
}

/** Preferences that must work before onboarding too. */
export interface DisplayPreferences {
  readAloud: boolean;
  reducedMotion: boolean;
  highContrast: boolean;
}

interface UserProfileContextValue {
  profile: UserProfile | null;
  isOnboarded: boolean;
  /** Effective preferences: the profile's when onboarded, otherwise the
   *  pre-onboarding guest preferences. Always usable. */
  preferences: DisplayPreferences;
  setProfile: (p: UserProfile) => Promise<void>;
  clearProfile: () => void;
  chatMode: "manual" | "auto";
  setChatMode: (m: "manual" | "auto") => void;
  markAgentMet: (agentId: string) => void;
  setReadAloud: (b: boolean) => void;
  setReducedMotion: (b: boolean) => void;
  setHighContrast: (b: boolean) => void;
}

const STORAGE_KEY = "township-user-profile";
const GUEST_PREFS_KEY = "township-guest-prefs";

const DEFAULT_PREFS: DisplayPreferences = {
  readAloud: false,
  reducedMotion: false,
  highContrast: false,
};

/** It was two switches once: sound allowed, and replies read at once. */
function readsAloud(p: { readAloud?: unknown; audioEnabled?: unknown; audioAutoplay?: unknown }): boolean {
  return typeof p.readAloud === "boolean" ? p.readAloud : p.audioEnabled !== false && p.audioAutoplay === true;
}

function readGuestPrefs(): DisplayPreferences {
  try {
    const raw = localStorage.getItem(GUEST_PREFS_KEY);
    if (!raw) return DEFAULT_PREFS;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return DEFAULT_PREFS;
    return {
      readAloud: readsAloud(parsed),
      reducedMotion: parsed.reducedMotion === true,
      highContrast: parsed.highContrast === true,
    };
  } catch {
    return DEFAULT_PREFS;
  }
}

// The hosted replay has no accounts and writes no profile data. A small
// in-memory guest lets first-time visitors use accessibility preferences and
// open the journal explainer without onboarding. It is never spawned on the
// map or listed as a resident (TownView gates all of that behind !DEMO_MODE).
const DEMO_GUEST_PROFILE: UserProfile = {
  name: "Visitor",
  town: "demo-town",
  politicalLeaning: "unaffiliated",
  topConcerns: [],
  personality: "Watching a recording.",
  initials: "DV",
  color: "var(--color-civic)",
  agentId: "player-demo-visitor",
  playerId: "demo-visitor",
  spriteKey: "char-player",
  readAloud: false,
  reducedMotion: false,
  highContrast: false,
  metAgents: [],
};

function freshDemoGuest(town: TownId): UserProfile {
  return {
    ...DEMO_GUEST_PROFILE,
    town,
    topConcerns: [],
    metAgents: [],
  };
}

const UserProfileContext = createContext<UserProfileContextValue | null>(null);

/* ── Helpers ──────────────────────────────────────────────────── */

function safeUUID(): string {
  try {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
      return crypto.randomUUID();
    }
  } catch {
    /* ignore */
  }
  // Fallback
  return Math.random().toString(36).slice(2, 10);
}

function migrateProfile(raw: unknown): UserProfile | null {
  if (!raw || typeof raw !== "object") return null;
  const p = raw as Partial<UserProfile>;
  if (!p.name || !p.town) return null;

  // Older profiles lack some of these.
  const migrated: UserProfile = {
    name: p.name,
    town: p.town as TownId,
    politicalLeaning: (p.politicalLeaning as PoliticalRegistration) ?? "unaffiliated",
    topConcerns: Array.isArray(p.topConcerns) ? p.topConcerns : [],
    personality: p.personality ?? "",
    initials: p.initials ?? p.name.slice(0, 2).toUpperCase(),
    color: p.color ?? "var(--color-neutral)",
    agentId: p.agentId ?? "",
    spriteKey: p.spriteKey,
    outfitKey: p.outfitKey,
    readAloud: readsAloud(p),
    reducedMotion: p.reducedMotion ?? false,
    highContrast: p.highContrast ?? false,
    metAgents: Array.isArray(p.metAgents) ? p.metAgents : [],
    playerId: p.playerId ?? `player-${safeUUID()}`,
  };
  return migrated;
}

function readStoredProfile(): UserProfile | null {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (!stored) return null;
    const parsed = JSON.parse(stored);
    const migrated = migrateProfile(parsed);
    // Persist generated privacy/session fields once so a pre-migration profile
    // does not receive a different player ID on every reload.
    if (migrated) localStorage.setItem(STORAGE_KEY, JSON.stringify(migrated));
    return migrated;
  } catch {
    return null;
  }
}

/* ── Provider ─────────────────────────────────────────────────── */

export function UserProfileProvider({ children }: { children: ReactNode }) {
  const scenario = useScenarioContext();
  const demoTown = scenario.scenario.towns[0]?.id ?? "demo-town";
  const [profile, setProfileState] = useState<UserProfile | null>(() => (
    DEMO_MODE ? freshDemoGuest(demoTown) : readStoredProfile()
  ));

  const [chatMode, setChatMode] = useState<"manual" | "auto">("manual");

  // Pre-onboarding guest preferences: the settings gear must work for a
  // first-time visitor, so its toggles fall back to this
  // small persisted store until a profile exists (then the profile wins).
  const [guestPrefs, setGuestPrefs] = useState<DisplayPreferences>(readGuestPrefs);

  const persistGuestPrefs = (next: DisplayPreferences) => {
    setGuestPrefs(next);
    if (DEMO_MODE) return;
    try {
      localStorage.setItem(GUEST_PREFS_KEY, JSON.stringify(next));
    } catch { /* private mode — session-only prefs */ }
  };

  // The staged scenario can change via ?scenario=. Keep the in-memory guest
  // rooted in that package rather than leaking the flagship's first town.
  const [rootedIn, setRootedIn] = useState(demoTown);
  if (DEMO_MODE && rootedIn !== demoTown) {
    setRootedIn(demoTown);
    setProfileState((prev) => prev ? { ...prev, town: demoTown } : freshDemoGuest(demoTown));
  }

  /** False when the browser would not keep it. The page goes on without:
   *  this also runs while rendering, where an error would take the page down. */
  const persist = (p: UserProfile | null): boolean => {
    if (DEMO_MODE) return true;
    try {
      if (p) localStorage.setItem(STORAGE_KEY, JSON.stringify(p));
      else localStorage.removeItem(STORAGE_KEY);
      return true;
    } catch {
      return false;
    }
  };

  const setProfile = async (p: UserProfile) => {
    // Ensure playerId is stable across re-saves
    const withId: UserProfile = {
      ...p,
      playerId: p.playerId ?? profile?.playerId ?? `player-${safeUUID()}`,
      metAgents: p.metAgents ?? profile?.metAgents ?? [],
      readAloud: p.readAloud ?? profile?.readAloud ?? guestPrefs.readAloud,
      reducedMotion: p.reducedMotion ?? profile?.reducedMotion ?? guestPrefs.reducedMotion,
      highContrast: p.highContrast ?? profile?.highContrast ?? guestPrefs.highContrast,
    };
    if (!DEMO_MODE && !await preparePlayerCapability()) {
      throw new Error("Private browser storage is unavailable.");
    }
    if (!persist(withId)) throw new Error("Private browser storage is unavailable.");
    setProfileState(withId);
  };

  const clearProfile = () => {
    if (!DEMO_MODE && profile?.playerId) forgetPlayer(profile.playerId);
    setProfileState(DEMO_MODE ? freshDemoGuest(demoTown) : null);
    persist(null);
  };

  const updateProfile = (patch: Partial<UserProfile>) => {
    setProfileState((prev) => {
      if (!prev) return prev;
      const next = { ...prev, ...patch };
      persist(next);
      return next;
    });
  };

  const markAgentMet = (agentId: string) => {
    setProfileState((prev) => {
      if (!prev) return prev;
      const met = prev.metAgents ?? [];
      if (met.includes(agentId)) return prev;
      const next = { ...prev, metAgents: [...met, agentId] };
      persist(next);
      return next;
    });
  };

  const setReadAloud = (b: boolean) =>
    profile ? updateProfile({ readAloud: b }) : persistGuestPrefs({ ...guestPrefs, readAloud: b });
  const setReducedMotion = (b: boolean) =>
    profile ? updateProfile({ reducedMotion: b }) : persistGuestPrefs({ ...guestPrefs, reducedMotion: b });
  const setHighContrast = (b: boolean) =>
    profile ? updateProfile({ highContrast: b }) : persistGuestPrefs({ ...guestPrefs, highContrast: b });

  const preferences: DisplayPreferences = profile
    ? {
        readAloud: profile.readAloud === true,
        reducedMotion: profile.reducedMotion === true,
        highContrast: profile.highContrast === true,
      }
    : guestPrefs;

  // Sync with storage changes from other tabs
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY) {
        try {
          const next = e.newValue ? migrateProfile(JSON.parse(e.newValue)) : null;
          setProfileState(next);
        } catch {
          setProfileState(null);
        }
      }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  return (
    <UserProfileContext.Provider
      value={{
        profile,
        isOnboarded: profile !== null,
        preferences,
        setProfile,
        clearProfile,
        chatMode,
        setChatMode,
        markAgentMet,
        setReadAloud,
        setReducedMotion,
        setHighContrast,
      }}
    >
      {children}
    </UserProfileContext.Provider>
  );
}

/* ── Hook ─────────────────────────────────────────────────────── */

export function useUserProfile(): UserProfileContextValue {
  const ctx = useContext(UserProfileContext);
  if (!ctx) throw new Error("useUserProfile must be used within UserProfileProvider");
  return ctx;
}
