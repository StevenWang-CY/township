/**
 * Boundary — a page that could not be opened says so, and the rest of the
 * site stays where it is.
 *
 * Every page is fetched when it is first opened. Its file can be gone: the
 * line is down, or the site has been published again since this tab was
 * opened. Then the new version is there to be had, and we start over with it.
 */
import { Component, type ReactNode } from "react";

const KEY = "township-started-over";
/** Not twice in a row: if starting over did not help, say what happened. */
const ONCE_MS = 60_000;
/** What the browsers say when a page's file does not come. */
const NOT_FETCHED = /dynamically imported module|importing a module script|preload CSS/i;

async function startOver(): Promise<void> {
  try {
    if (Date.now() - Number(sessionStorage.getItem(KEY) ?? 0) < ONCE_MS) return;
    const { ok } = await fetch(window.location.pathname, { cache: "no-store" });
    if (!ok) return;
    sessionStorage.setItem(KEY, String(Date.now()));
    window.location.reload();
  } catch { /* No line, or no storage to remember it by: the button is there. */ }
}

interface Props { at: string; children: ReactNode }
interface State { failed: boolean; at: string }

export default class Boundary extends Component<Props, State> {
  state: State = { failed: false, at: this.props.at };

  static getDerivedStateFromError(): Partial<State> { return { failed: true }; }

  /** Another page is another chance. */
  static getDerivedStateFromProps({ at }: Props, state: State): Partial<State> | null {
    return at === state.at ? null : { failed: false, at };
  }

  componentDidCatch(error: Error): void {
    if (NOT_FETCHED.test(error.message)) void startOver();
  }

  render(): ReactNode {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="route-loading" role="alert">
        <p>This page could not be opened.</p>
        <button type="button" className="btn btn--primary" onClick={() => window.location.reload()}>Load it again</button>
      </div>
    );
  }
}
