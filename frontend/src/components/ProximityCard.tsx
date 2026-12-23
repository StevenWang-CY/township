/**
 * ProximityCard — the small card over somebody you have walked up to.
 *
 * It says what it does: talk to this person. The whole card is the button,
 * and the key printed on it does the same thing. Whoever mounts it puts the
 * point it hangs from just over their hair.
 */
import { useMediaQuery } from "../lib/breakpoints";
import type { AgentState } from "../types/messages";
import Icon from "./Icon";
import { fullName, workWords } from "./person/words";
import { label, whole } from "./town/knit";

interface ProximityCardProps {
  agent: AgentState;
  /** They have just stepped out of reach: the card is on its way out. */
  stale?: boolean;
  onTalk: () => void;
}

export default function ProximityCard({ agent, stale = false, onTalk }: ProximityCardProps) {
  const touch = useMediaQuery("(pointer: coarse)");
  return (
    <button type="button" className="proximity-card" disabled={stale} onClick={onTalk}>
      <span className="proximity-name">Talk to {whole(fullName(agent))}</span>
      {touch ? <Icon name="talk" size={18} /> : <kbd className="key" aria-hidden="true">E</kbd>}
      <span className="where proximity-work">{label(workWords(agent.occupation))}</span>
    </button>
  );
}
