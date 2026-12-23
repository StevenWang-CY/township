import { reducedMotion } from "../../lib/motion";

/** Bring part of the page to the top. Only the page itself moves: asking the
 *  browser to scroll something into view would nudge the app's frame as well. */
export function turnTo(part: Element | null | undefined): void {
  const page = part?.closest("main");
  if (!part || !page) return;
  page.scrollTo({
    top: page.scrollTop + part.getBoundingClientRect().top - page.getBoundingClientRect().top,
    behavior: reducedMotion() ? "auto" : "smooth",
  });
}
