/**
 * ahead — when the story comes back to somebody.
 *
 * A recording knows what is coming. The page says only when and with whom,
 * never what will happen. Pure module.
 */
import { isScene, type StoryScene, type TownStory } from "../../lib/story/types";

export interface Ahead {
  /** Event index to land on. */
  at: number;
  /** "2026-03-30", or null for a recording without a calendar. */
  date: string | null;
  /** Whoever they will be with, when it is a talk. */
  people: string[];
  place: string | null;
}

function includes(scene: StoryScene, agentId: string): boolean {
  switch (scene.kind) {
    case "talk": return scene.people.includes(agentId);
    case "turn":
    case "vote": return scene.agentId === agentId;
    case "news": return scene.reaction?.agentId === agentId;
    case "count": return scene.closing.some((c) => c.agentId === agentId);
  }
}

/** Their next scene in this town's story after `position`, if it has one. */
export function aheadFor(story: TownStory | null | undefined, agentId: string, position: number): Ahead | null {
  const next = story?.steps.find((s): s is StoryScene => isScene(s) && s.from >= position && includes(s, agentId));
  if (!story || !next) return null;
  let date: string | null = null;
  for (const day of story.days) if (day.at <= next.from) date = day.date;
  return {
    at: next.from,
    date,
    people: next.kind === "talk" ? next.people.filter((id) => id !== agentId) : [],
    place: next.kind === "talk" ? next.place : null,
  };
}
