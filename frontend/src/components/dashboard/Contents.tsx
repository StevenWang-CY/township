/** Contents — what is on this page, for a page this long. */
import { memo } from "react";
import { turnTo } from "./turnTo";

const PARTS = [
  { id: "diary", name: "How minds changed", when: "always" },
  { id: "threads", name: "Who moved whom", when: "tied" },
  { id: "towns", name: "Town by town", when: "towns" },
  { id: "talk", name: "What they talked about", when: "talked" },
  { id: "votes", name: "Who voted", when: "votes" },
] as const;

function Contents(props: { tied: boolean; talked: boolean; votes: boolean; towns: boolean }) {
  return (
    <nav className="ledger-contents" aria-label="On this page">
      <ul>
        {PARTS.filter((p) => p.when === "always" || props[p.when]).map((p) => (
          <li key={p.id}>
            <button
              type="button"
              onClick={() => {
                const title = document.getElementById(`${p.id}-title`);
                turnTo(title?.closest("section"));
                title?.focus({ preventScroll: true });
              }}
            >{p.name}</button>
          </li>
        ))}
      </ul>
    </nav>
  );
}

export default memo(Contents);
