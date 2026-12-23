/**
 * stageView — what the interface needs to draw over the world, this frame.
 *
 * The canvas holds pictures; every word is set by the DOM in real type. This
 * is the whole contract between them: points in CSS pixels inside the canvas
 * box, refreshed once per frame. Nothing here goes through React state.
 */
import type { SpeechKind, SpeechTone } from "../people/speech";

export interface ScreenPoint { x: number; y: number }

export interface SpeechView {
  /** Changes with every new cue, so a card can be reused or replaced. */
  id: number;
  agentId: string;
  name: string;
  /** Stance colour, or null for undecided. */
  color: string | null;
  kind: SpeechKind;
  tone: SpeechTone;
  /** Just over the hair. */
  at: ScreenPoint;
  /** Under the feet, for a card that has to sit below. */
  below: ScreenPoint;
  text: string;
  /** The same in English, when it was said in another language. */
  gloss?: string;
  page: number;
  pages: number;
  /** How much of this page has been said, 0..1. */
  spoken: number;
  onScreen: boolean;
}

export interface NameView { id: string; name: string; at: ScreenPoint; color: string | null; strong: boolean }
export interface PlaceView { name: string; at: ScreenPoint; inside: number; near: number }

export interface StageView {
  /** CSS pixels per texel, for anything that must scale with the picture. */
  scale: number;
  width: number;
  height: number;
  /** Paper over the picture during a cut, 0..1. */
  veil: number;
  speech: SpeechView[];
  names: NameView[];
  /** Place names, brightest near the middle of a close view. */
  places: PlaceView[];
}

