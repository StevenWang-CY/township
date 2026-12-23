/** words — how a headline went down, in sentences. Pure module. */
import { count, Count, list } from "../../../lib/story/words";
import type { Group, Take } from "./happenings";

/** "Seventeen were angry and nine anxious." The larger share speaks first. */
function felt(groups: readonly Group[]): string {
  const [first, ...rest] = [...groups].sort((a, b) => b.takes.length - a.takes.length);
  if (!first) return "";
  if (rest.length === 0) return `${["", "They", "Both"][first.takes.length] ?? "All of them"} were ${first.feeling}.`;
  const n = first.takes.length;
  return `${list([`${Count(n)} ${n === 1 ? "was" : "were"} ${first.feeling}`, ...rest.map((g) => `${count(g.takes.length)} ${g.feeling}`)])}.`;
}

/** What it did to their choices. Only somebody who has one can be surer of it. */
function shook(takes: readonly Take[], undecidedId: string): string {
  const held = takes.filter((t) => t.stance !== undecidedId);
  const surer = held.filter((t) => t.effect === "strengthens_current").length;
  const shaken = held.filter((t) => t.effect === "weakens_current").length;
  const changed = takes.filter((t) => t.effect === "changes_mind").length;
  const said: string[] = [];
  const say = (n: number, what: string) => { if (n > 0) said.push(`${said.length === 0 ? Count(n) : count(n)} ${what}`); };
  say(surer, "came away surer of their choice");
  say(shaken, surer > 0 ? "less sure" : "came away less sure of their choice");
  say(changed, `said it changed their ${changed === 1 ? "mind" : "minds"}`);
  return said.length === 0 ? "It moved nobody." : `${list(said)}.`;
}

/** The whole story of a headline in three short sentences. */
export function tookIt(takes: readonly Take[], groups: readonly Group[], undecidedId: string): string {
  const n = takes.length;
  if (n === 0) return "";
  return `${Count(n)} ${n === 1 ? "person" : "people"} said what they made of it. ${felt(groups)} ${shook(takes, undecidedId)}`;
}

/** What it did to one of them, after "Leaning to Mejia at the time". */
export function effectOn(take: Take, undecidedId: string): string {
  const open = take.stance === undecidedId;
  switch (take.effect) {
    case "strengthens_current": return open ? "It gave them something to weigh." : "It made them surer.";
    case "weakens_current": return open ? "It gave them something to weigh." : "It made them less sure.";
    case "changes_mind": return "It changed their mind.";
    default: return open ? "It settled nothing for them." : "It did not move them.";
  }
}
