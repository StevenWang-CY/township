/**
 * Exchange — what the two of you said, in order.
 *
 * Theirs in the voice of the town, with their face beside it; yours next to
 * it on a slip of its own; and now and then a line from the narrator. Two
 * people talking need no quotation marks: a face and a slip do for them.
 */
import { typeset } from "../../lib/story/cut";
import type { ChatMessage } from "../../types/messages";
import Icon from "../Icon";
import Portrait from "../Portrait";
import { cutToFit } from "../town/knit";
import { spoken } from "./SpeechText";
import type { Voice } from "./voice";
import { tongueOf } from "../../lib/story/words";
import { finished } from "./words";

export type Spoken = Pick<ChatMessage, "id" | "role" | "content">;

function Listen({ message, voice }: { message: Spoken; voice: Voice }) {
  const mine = voice.line?.id === message.id ? voice.line.state : null;
  if (mine === "failed") return <p className="where" role="status">{voice.none ? "No voice is set up on the town’s server." : "The voice would not play."}</p>;
  if (voice.none) return null;
  const on = mine !== null;
  return (
    <button
      type="button" className="exchange-listen" aria-label={on ? undefined : "Hear this aloud"}
      onClick={() => (on ? voice.stop() : voice.read(message.id, message.content))}
    >
      <Icon name={on ? "sound-off" : "sound"} size={16} />
      {on && (mine === "loading" ? "Finding the voice…" : "Stop")}
    </button>
  );
}

interface ExchangeProps {
  lines: readonly Spoken[];
  agentId: string;
  /** What they are called, for whoever cannot see the face. */
  name: string;
  /** Reads their lines aloud, where that is offered. */
  voice?: Voice;
}

export default function Exchange({ lines, agentId, name, voice }: ExchangeProps) {
  return (
    <ol className="exchange">
      {lines.map((line) => (
        <li key={line.id} className={`exchange-line exchange-line--${line.role}`}>
          {line.role === "agent" && (
            <>
              <Portrait agentId={agentId} size={30} />
              <div>
                <p className="exchange-theirs"><span className="sr-only">{name}: </span><span lang={tongueOf(line.content)}>{spoken(typeset(finished(line.content).text))}</span></p>
                {voice && <Listen message={line} voice={voice} />}
              </div>
            </>
          )}
          {line.role === "user" && <p ref={cutToFit} className="exchange-yours"><span className="sr-only">You: </span>{typeset(line.content)}</p>}
          {line.role === "system" && <p className="aside-line">{line.content}</p>}
        </li>
      ))}
    </ol>
  );
}
