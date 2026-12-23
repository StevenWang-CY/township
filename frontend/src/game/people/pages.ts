/**
 * pages — a spoken paragraph, one breath at a time.
 *
 * Speech is shown a page at a time beside the person saying it. A page is
 * whole sentences, or whole clauses when a sentence runs long, and never
 * more than fits in two or three short lines.
 */

/** Characters that sit comfortably on one card. */
export const PAGE_CHARS = 116;

export function pagesOf(text: string, most = PAGE_CHARS): string[] {
  const clean = text.replace(/\s+/g, " ").trim();
  if (!clean) return [];
  const sentences = clean.match(/[^.!?…]+[.!?…]+["”’)]*\s*|[^.!?…]+$/g) ?? [clean];
  const bits = sentences.flatMap((s) => (s.trim().length <= most ? [s.trim()] : clauses(s.trim(), most)));
  const pages: string[] = [];
  for (const bit of bits) {
    const last = pages[pages.length - 1];
    if (last !== undefined && last.length + 1 + bit.length <= most) pages[pages.length - 1] = `${last} ${bit}`;
    else pages.push(bit);
  }
  return pages;
}

/** Break a long sentence after a comma, semicolon or dash near the middle;
 *  failing that, between two words. */
function clauses(sentence: string, most: number): string[] {
  if (sentence.length <= most) return [sentence];
  const middle = Math.min(most, Math.ceil(sentence.length / 2) + 12);
  let cut = -1;
  for (const m of sentence.matchAll(/[,;:—–]["”’]?\s/g)) {
    const at = m.index + m[0].length;
    if (at <= most && (cut < 0 || Math.abs(at - middle) < Math.abs(cut - middle))) cut = at;
  }
  if (cut < most * 0.3) cut = sentence.lastIndexOf(" ", Math.min(middle, most)) + 1;
  if (cut <= 0) return [sentence];
  return [sentence.slice(0, cut).trim(), ...clauses(sentence.slice(cut).trim(), most)];
}
