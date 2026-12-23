/**
 * wordLayer — every word in the world, set in real type.
 *
 * The canvas draws pictures; this draws language over it. Once per frame it
 * takes the scene's list of who is speaking and where, and moves a handful of
 * elements to match, in the same frame the picture moves. Nothing here is
 * React: a sentence is laid out once, then only its position and the number
 * of words spoken so far change.
 */
import type { NameView, PlaceView, SpeechView, StageView } from "../../game/town/stageView";
import { inner, typeset } from "../../lib/story/cut";
import { hung, knit, reach } from "./knit";
import { aside, beside, CLEAR, meets, TAIL, type Box, type Step } from "./room";

/** Space kept between a card and the edge of the picture, and the least of it,
 *  in a picture that is hardly higher than the card. */
const MARGIN = 14;
const LEAST = 4;
/** From the hair to the card. */
const LIFT = 9;
/** Between one name and the next. */
const NAME_GAP = 2;
const LEAVE_MS = 200;
/** While a card is still coming up it may yet choose its place; after that it
 *  holds still, for whoever is reading it. */
const SETTLE_MS = 250;

/** A face in the picture, and whose it is. */
export interface Face extends Box { id: string }

interface Card extends Box {
  root: HTMLDivElement;
  text: HTMLParagraphElement;
  gloss?: HTMLParagraphElement;
  tail: HTMLSpanElement;
  words: HTMLSpanElement[];
  page: number;
  said: number;
  /** How far it lies from the middle of its speaker, for the sake of others,
   *  and when it was last given something to say. */
  step: Step;
  since: number;
}

interface Label { root: HTMLDivElement; w: number; h: number }

const make = <K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, parent?: Element): HTMLElementTagNameMap[K] => {
  const el = document.createElement(tag);
  el.className = cls;
  parent?.append(el);
  return el;
};
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** What else lies on the picture: the camera's buttons, and how far down a slip
 *  of paper at its head keeps the room for itself. */
export function around(picture: Element): { top: number; buttons: Box[] } {
  const home = picture.getBoundingClientRect();
  const slip = picture.getElementsByClassName("stage-slip")[0];
  return {
    top: slip ? slip.getBoundingClientRect().bottom - home.top + CLEAR : 0,
    buttons: [...picture.querySelectorAll(".stage-tools > *")].map((el) => {
      const { left, top, width, height } = el.getBoundingClientRect();
      return { x: left - home.left, y: top - home.top, w: width, h: height };
    }),
  };
}

export class WordLayer {
  private readonly cards = new Map<number, Card>();
  private readonly names = new Map<string, Label>();
  private readonly places = new Map<string, Label>();
  private readonly timers = new Set<number>();
  /** Height of whatever sits over the bottom of the picture. */
  floor = 0;
  /** Where the camera's buttons are: nothing said may lie under them. */
  private buttons: Box[] = [];
  /** A slip of paper at the head of the picture, while there is one, and where
   *  the room for words begins below it. */
  private slip: Element | undefined;
  private top = MARGIN;
  /** The picture these were measured in. */
  private size = "";

  constructor(
    private readonly root: HTMLElement,
    private readonly shortName: (id: string, name: string) => string,
    /** Whoever stands in the picture. Asked for when there is a card to lay. */
    private readonly faces: (view: StageView) => Face[],
  ) {}

  draw(view: StageView): void {
    this.drawPlaces(view);
    this.drawSpeech(view);
    this.drawNames(view);
  }

  /* ── Speech ───────────────────────────────────────────────── */

  private card(s: SpeechView): Card {
    const known = this.cards.get(s.id);
    if (known) return known;
    const root = make("div", `say say--${s.kind}`, this.root);
    root.style.setProperty("--stance", s.color ?? "transparent");
    if (s.kind !== "thought") {
      const who = make("p", `say-who${s.color ? "" : " say-who--undecided"}`, root);
      who.textContent = this.shortName(s.agentId, s.name);
    }
    const text = make("p", "say-text", root);
    const tail = make("span", "say-tail", root);
    const card: Card = { root, text, tail, words: [], page: -1, said: 0, step: { dx: 0, dy: 0 }, since: 0, x: 0, y: 0, w: 0, h: 0 };
    this.cards.set(s.id, card);
    return card;
  }

  private setPage(card: Card, s: SpeechView): void {
    card.page = s.page;
    card.said = 0;
    card.since = performance.now();
    card.text.textContent = "";
    // A thought is a murmur to oneself; speech is a quotation, and what it
    // quotes in turn takes single marks.
    const full = knit(s.kind === "thought" ? typeset(s.text) : `${s.page === 0 ? "“" : ""}${inner(s.text)}${s.page === s.pages - 1 ? "”" : ""}`);
    card.text.className = `say-text${hung(full)}`;
    card.words = full.split(" ").map((w, i) => {
      if (i > 0) card.text.append(" ");
      const el = make("span", "", card.text);
      el.textContent = w;
      return el;
    });
    card.gloss?.remove();
    card.gloss = undefined;
    if (s.gloss) {
      card.gloss = make("p", "say-gloss");
      card.gloss.textContent = knit(typeset(s.gloss));
      card.text.after(card.gloss);
    }
    // Lines of one length stop short of the edge: the card goes in to meet them.
    const { root } = card;
    root.style.width = "";
    const longest = Math.max(...[...root.querySelectorAll("p")].map(reach));
    const spare = Math.floor(card.text.clientWidth - longest) - 1;
    if (spare > 0) root.style.width = `${root.offsetWidth - spare}px`;
    card.w = root.offsetWidth;
    card.h = root.offsetHeight;
  }

  /** What else lies on the picture. Measured when there is a new line to set,
   *  another slip, or a picture of another size, and not once a frame. */
  private lookAround(view: StageView, fresh: boolean): void {
    const picture = this.root.parentElement;
    if (!picture) return;
    const slip = picture.getElementsByClassName("stage-slip")[0];
    const size = `${view.width} ${view.height}`;
    if (!fresh && slip === this.slip && size === this.size) return;
    this.slip = slip;
    this.size = size;
    const { top, buttons } = around(picture);
    this.top = top || MARGIN;
    this.buttons = buttons;
  }

  /** Over the hair, or under the feet where there is no room for that and more
   *  of it below. */
  private home(card: Card, s: SpeechView, view: StageView): { above: boolean; at: Box } {
    const over = s.at.y - LIFT - card.h;
    const under = s.below.y + LIFT;
    const above = over >= this.top || over - this.top >= this.lowest(card, view) - under;
    return { above, at: { x: s.at.x - card.w / 2, y: above ? over : under, w: card.w, h: card.h } };
  }

  /** As far down as a card may begin. */
  private lowest(card: Box, view: StageView): number {
    return view.height - this.floor - card.h - MARGIN;
  }

  /** The same place, inside the picture and clear of the buttons. */
  private inside(at: Box, view: StageView): Box {
    const lowest = this.lowest(at, view);
    const highest = lowest < this.top && this.top === MARGIN ? Math.max(LEAST, lowest) : this.top;
    const y = clamp(at.y, highest, Math.max(highest, lowest));
    const x = clamp(at.x, MARGIN, Math.max(MARGIN, view.width - at.w - MARGIN));
    return { ...at, y, x: beside({ ...at, x, y }, this.buttons, MARGIN) };
  }

  private drawSpeech(view: StageView): void {
    const live = new Set<number>();
    const heard = view.speech.filter((s) => s.onScreen);
    const fresh = heard.filter((s) => this.card(s).page !== s.page);
    for (const s of fresh) this.setPage(this.card(s), s);
    if (heard.length > 0) this.lookAround(view, fresh.length > 0);
    const now = performance.now();
    const settling = heard.filter((s) => now - this.card(s).since < SETTLE_MS);
    const faces = settling.length > 0 ? this.faces(view) : [];
    for (const s of settling) {
      const card = this.card(s);
      card.step = aside(this.home(card, s, view).at, faces, faces.find((f) => f.id === s.agentId), (at) => this.inside(at, view));
    }
    const { top } = this;
    let ceiling = Infinity;
    for (const s of heard) {
      live.add(s.id);
      const card = this.card(s);
      const said = Math.ceil(s.spoken * card.words.length);
      for (; card.said < said; card.said++) card.words[card.said].className = "on";

      const { above, at } = this.home(card, s, view);
      at.x += card.step.dx;
      if (above) at.y += card.step.dy;
      // Two people speaking at once: the later card gives way upward.
      if (above && at.y + card.h > ceiling) at.y = Math.max(top, ceiling - card.h - 6);
      ceiling = Math.min(ceiling, at.y);
      const { x, y } = this.inside(at, view);
      card.x = x;
      card.y = y;
      card.root.classList.toggle("say--under", !above);
      card.root.style.transform = `translate3d(${Math.round(x)}px, ${Math.round(y)}px, 0)`;
      card.tail.style.transform = `translateX(${Math.round(clamp(s.at.x - x, TAIL, card.w - TAIL))}px)`;
    }
    for (const [id, card] of this.cards) if (!live.has(id)) {
      this.cards.delete(id);
      this.leave(card.root);
    }
  }

  private leave(el: HTMLElement): void {
    el.classList.add("leaving");
    const timer = window.setTimeout(() => { this.timers.delete(timer); el.remove(); }, LEAVE_MS);
    this.timers.add(timer);
  }

  /* ── Names ────────────────────────────────────────────────── */

  private drawNames(view: StageView): void {
    const live = new Set<string>();
    const set: Box[] = [];
    // Whoever was chosen keeps their place over their own head; the others
    // make room, upward. All of them give way to what is being said.
    for (const n of [...view.names].sort((a, b) => Number(b.strong) - Number(a.strong))) {
      live.add(n.id);
      const { root, w, h } = this.names.get(n.id) ?? this.name(n);
      const tag: Box = { w, h, x: clamp(n.at.x - w / 2, NAME_GAP, Math.max(NAME_GAP, view.width - w - NAME_GAP)), y: n.at.y - 5 - h };
      for (let under = set.find((o) => meets(tag, o, NAME_GAP)); under; under = set.find((o) => meets(tag, o, NAME_GAP))) tag.y = under.y - h - NAME_GAP;
      set.push(tag);
      root.classList.toggle("name-tag--hushed", [...this.cards.values()].some((card) => meets(tag, card, 0)));
      root.style.transform = `translate3d(${Math.round(tag.x)}px, ${Math.round(tag.y)}px, 0)`;
    }
    for (const [id, { root }] of this.names) if (!live.has(id)) { this.names.delete(id); root.remove(); }
  }

  private name(n: NameView): Label {
    const root = make("div", `name-tag${n.color ? "" : " name-tag--undecided"}`, this.root);
    root.style.setProperty("--stance", n.color ?? "transparent");
    root.textContent = this.shortName(n.id, n.name);
    const label = { root, w: root.offsetWidth, h: root.offsetHeight };
    this.names.set(n.id, label);
    return label;
  }

  /* ── Places ───────────────────────────────────────────────── */

  /** Lettering on the map: it comes up as the camera comes close, and gives
   *  way to anyone who is speaking. It is there or it is not. A name that is
   *  only half there is a name nobody can read. */
  private drawPlaces(view: StageView): void {
    // Too far off there are too many; too close, the faces matter more.
    const close = clamp((view.scale - 1.25) / 0.6, 0, 1) * clamp((4.2 - view.scale) / 0.8, 0, 1) * (1 - view.veil);
    const quiet = !view.speech.some((s) => s.kind === "line");
    const live = new Set<string>();
    for (const p of view.places) {
      const near = p.near * close;
      if (near < 0.04) continue;
      live.add(p.name);
      const known = this.places.get(p.name);
      const { root, w, h } = known ?? this.place(p);
      // Nor is half a name at the edge of the picture.
      const whole = Math.min(p.at.x, view.width - p.at.x) - w / 2 > 4;
      // It stays up a little longer than it took to come, or it would flicker.
      const up = Boolean(known) && quiet && whole && near > (root.dataset.up ? 0.3 : 0.5);
      if (up) root.dataset.up = "true";
      else delete root.dataset.up;
      root.style.transform = `translate3d(${Math.round(p.at.x - w / 2)}px, ${Math.round(p.at.y - h)}px, 0)`;
    }
    for (const [name, { root }] of this.places) if (!live.has(name)) { this.places.delete(name); root.remove(); }
  }

  private place(p: PlaceView): Label {
    const root = make("div", "place-name", this.root);
    root.textContent = typeset(p.name);
    const label = { root, w: root.offsetWidth, h: root.offsetHeight };
    this.places.set(p.name, label);
    return label;
  }

  /* ── The end ──────────────────────────────────────────────── */

  destroy(): void {
    for (const t of this.timers) window.clearTimeout(t);
    this.timers.clear();
    this.cards.clear();
    this.names.clear();
    this.places.clear();
    this.root.textContent = "";
  }
}
