/** Shelf — what has reached town, to choose from. */
import { memo } from "react";
import { asHeadline } from "../model/prose";
import type { Happening } from "./happenings";

interface ShelfProps {
  list: readonly Happening[];
  chosen: string | null;
  onChoose: (id: string) => void;
  /** When it reached town, in a word or two. */
  when: (h: Happening) => string;
  whole: boolean;
}

function Shelf({ list, chosen, onChoose, when, whole }: ShelfProps) {
  return (
    <nav className="wi-shelf" aria-label="What reached town">
      <ul>
        {list.map((h) => (
          <li key={h.id}>
            <button type="button" aria-current={h.id === chosen || undefined} onClick={() => onChoose(h.id)}>
              <span className="wi-shelf-when">
                <span>{h.kind === "asked" ? "You asked" : when(h)}</span>
                <span>{h.waiting ? "Asking…" : `${h.takes.length} ${h.takes.length === 1 ? "person" : "people"}`}</span>
              </span>
              <span className={h.kind === "asked" ? "wi-shelf-headline is-asked" : "wi-shelf-headline"}>{asHeadline(h.headline)}</span>
            </button>
          </li>
        ))}
      </ul>
      {!whole && <p className="wi-shelf-more" role="status">Opening the later days…</p>}
    </nav>
  );
}

export default memo(Shelf);
