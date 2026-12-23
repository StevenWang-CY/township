/**
 * opening — is there a title page to turn first?
 *
 * The first town someone visits opens on its title page: who lives here and
 * what they have to decide. After that, and for stills, the recording just
 * plays.
 */
const KEY = "township-opened";

/** The town in the address bar: its story opens first. */
export function townFromLocation(): string | null {
  return /#\/town\/([^/?#]+)/.exec(window.location.hash)?.[1] ?? null;
}

export function onTownPage(): boolean {
  const { hash } = window.location;
  return hash === "" || hash === "#" || hash === "#/" || /^#\/town\//.test(hash);
}

export function openingDue(scenarioId: string): boolean {
  try {
    if (new URLSearchParams(window.location.search).get("capture") === "1") return false;
    return onTownPage() && sessionStorage.getItem(KEY) !== scenarioId;
  } catch {
    return false;
  }
}

export function markOpened(scenarioId: string): void {
  try { sessionStorage.setItem(KEY, scenarioId); } catch { /* private mode: it opens again next time */ }
}
