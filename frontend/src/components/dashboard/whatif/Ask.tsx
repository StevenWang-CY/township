/** Ask — put something to a live town, and wait while people take it in. */
import { useId, useState, type FormEvent, type RefObject } from "react";

interface AskProps {
  text: string;
  onText: (text: string) => void;
  field: RefObject<HTMLTextAreaElement | null>;
  connected: boolean;
  /** A day is being lived; nobody can be stopped in the middle of it. */
  running: boolean;
  onAsk: () => void;
}

const MAX = 4000;

export default function Ask({ text, onText, field, connected, running, onAsk }: AskProps) {
  const [asking, setAsking] = useState(false);
  const [trouble, setTrouble] = useState<string | null>(null);
  const note = useId();

  const ask = async (e: FormEvent) => {
    e.preventDefault();
    const description = text.trim();
    if (!description || asking || running) return;
    setAsking(true);
    setTrouble(null);
    onAsk();
    try {
      // The answers come over the socket as they are given; this only waits.
      const res = await fetch("/api/gods-view", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ description }) });
      if (res.status === 409) throw new Error("The residents are busy, with the campaign or with another question. Ask again in a while.");
      if (!res.ok) throw new Error("The question did not get through. Try again in a moment.");
      onText("");
    } catch (err) {
      setTrouble(err instanceof TypeError ? "The town’s server is not answering. Check that it is running, then ask again." : err instanceof Error ? err.message : String(err));
    } finally {
      setAsking(false);
    }
  };

  return (
    <form className="wi-ask" onSubmit={ask}>
      <label htmlFor="gods-view-prompt">Something happens</label>
      <textarea
        id="gods-view-prompt" className="input input--words" ref={field} rows={3} maxLength={MAX} value={text} aria-describedby={note}
        placeholder="The bridge closes. The plant is hiring again. The power is out for a week."
        onChange={(e) => onText(e.target.value)}
      />
      <div>
        <button type="submit" className="btn btn--primary" disabled={asking || running || !connected || text.trim() === ""}>{asking ? "Asking…" : "Ask the residents"}</button>
        <p id={note} className="where">{running ? "The town is still busy. You can ask when it is done, or stop it below." : "Every resident hears it at once, and it stays with them."}</p>
      </div>
      {trouble && <p className="wi-ask-trouble" role="alert">{trouble}</p>}
    </form>
  );
}
