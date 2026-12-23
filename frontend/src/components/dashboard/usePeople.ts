/**
 * usePeople — who the page is about.
 *
 * Every figure here is made of residents, so names, faces and the one person
 * a reader has chosen to follow live in one place. Following somebody is the
 * page's only filter: the river, the diary, the threads and the count all
 * answer to it.
 */
import { createContext, useContext } from "react";
import type { AgentState } from "../../types/messages";
import type { Everybody } from "./faces";
import type { Lexicon } from "./model/prose";

export interface Person {
  id: string;
  /** "Mike Brennan" */
  name: string;
  /** "Mike" */
  called: string;
  /** Two people written as one resident: they were, not was. */
  plural: boolean;
  town: string;
  occupation: string;
  /** A resident written by an author, rather than a generated neighbor. */
  voice: boolean;
  /** False for somebody whose own story says they cannot. */
  votes: boolean;
}

/** Recordings made before the question was asked count everybody. */
export const canVote = (a: AgentState): boolean => a.can_vote !== false;

export interface PeopleValue {
  all: Person[];
  person: (id: string | null | undefined) => Person | undefined;
  following: string | null;
  follow: (id: string | null) => void;
  sheet: Everybody;
  /** The scenario's own words, for sentences built from the record. */
  lex: Lexicon;
}

export const PeopleContext = createContext<PeopleValue | null>(null);

export function usePeople(): PeopleValue {
  const value = useContext(PeopleContext);
  if (!value) throw new Error("usePeople must be used inside <PeopleProvider>");
  return value;
}
