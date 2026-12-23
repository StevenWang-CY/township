/**
 * Story — what has happened here, the way a neighbor would tell it.
 *
 * What is happening now sits at the top and is written out as it is said.
 * Everything before it is a line you can go back to, newest first, one day
 * under another. Nothing that has not happened yet is on this page.
 */
import { memo, useMemo, useState, type ReactNode } from "react";
import { useEngine } from "../../demo/DemoPlayerContext";
import { asProse, quoted, typeset } from "../../lib/story/cut";
import { Count, count, list } from "../../lib/story/words";
import type { CountStep, NewsStep, StoryLine, StoryScene, TalkStep, TurnStep, VoteStep } from "../../lib/story/types";
import { formatDate } from "../../lib/calendar";
import type { SimulationEvent } from "../../types/messages";
import Icon from "../Icon";
import SpeechText, { LeftOutNote } from "../person/SpeechText";
import type { Names } from "../person/usePerson";
import { Face, Stance } from "./bits";
import { heading, hung, passage } from "./knit";
import { useCountdown } from "./TownMast";
import type { Told } from "./telling";

export interface StoryProps {
  /** Every scene so far, oldest first. The last may still be going on. */
  told: Told[];
  /** Key of the scene on stage at this moment, if any. */
  current: string | null;
  /** Key of the scene to tell, where that is not simply the last one: a live
   *  town has talks going on that the stage is not with. */
  telling?: string | null;
  /** Lines of it that have been heard. */
  heard: number;
  /** The change of mind on stage has happened. Until then only its reasons
   *  are on the page. */
  landed: boolean;
  day: number | null;
  dayOf: (day: number | null) => { date: string | null; title: string | null; line: string | null };
  names: Names;
  /** Where each resident stood when a scene took place. */
  optionAt: (agentId: string, at: number) => string | null;
  onGoTo?: (told: Told) => void;
  onOpenPerson: (agentId: string) => void;
  /** The town's ballots, for the count. */
  votes: ReactNode;
  /** Said when there is nothing to tell yet. */
  empty: ReactNode;
  /** Said when there is nothing more to tell. */
  ending?: ReactNode;
}

type Shared = Pick<StoryProps, "names" | "optionAt" | "onOpenPerson">;

function Title({ text }: { text: string }) {
  const set = heading(typeset(text));
  return <h3 className={`title title--sm${hung(set)}`}>{set}</h3>;
}

/** What the narrator says of it. */
function Narration({ text, className }: { text: string; className: string }) {
  return <p className={`prose prose--told ${className}${hung(text)}`}>{passage(text)}</p>;
}

/* ── What is happening ────────────────────────────────────── */

/** What somebody said: the part the picture heard, and the rest of it for
 *  whoever wants all their words. */
function Said({ line }: { line: StoryLine }) {
  const engine = useEngine();
  const [all, setAll] = useState(false);
  const event = engine?.eventAt(line.at) as SimulationEvent | undefined;
  const whole = event?.type === "agent_speech" ? event.text : null;
  return (
    <>
      <p className="prose hung">{all && whole ? <SpeechText text={whole} /> : passage(quoted(whole ? asProse(line.pages, whole) : line.pages.join(" ")))}</p>
      {all && <LeftOutNote texts={[whole]} />}
      {line.gloss && !all && <p className="line-gloss">In English: {passage(line.gloss.join(" "))}</p>}
      {line.trimmed && whole && <button type="button" className="link line-more" aria-expanded={all} onClick={() => setAll((a) => !a)}>{all ? "Less" : "More"}</button>}
    </>
  );
}

function TalkNow({ scene, where, heard, live, names, optionAt, onOpenPerson }: { scene: TalkStep; where: string | null; heard: number; live: boolean } & Shared) {
  const lines = scene.lines.slice(0, heard);
  return (
    <>
      <p className="where">{where}</p>
      <Title text={scene.title} />
      {scene.setup && lines.length === 0 && <Narration text={scene.setup} className="now-setup" />}
      {lines.length > 0 && (
        <ol className="lines">
          {lines.map((l, i) => (
            <li key={l.at} className="line" aria-current={live && i === heard - 1 ? "true" : undefined}>
              <button type="button" className="line-face" onClick={() => onOpenPerson(l.agentId)} aria-label={`About ${names(l.agentId).full}`}>
                <Face id={l.agentId} option={optionAt(l.agentId, scene.from)} size={34} />
              </button>
              <div>
                <p className="line-who">{names(l.agentId).short}</p>
                <Said line={l} />
              </div>
            </li>
          ))}
        </ol>
      )}
      {scene.after && !live && <Narration text={scene.after} className="now-after" />}
    </>
  );
}

/** Back to a talk, if it is one the story has told. */
type Replay = (talkId: string | undefined) => (() => void) | null;

function hearAgain(cause: TurnStep["because"][number], replay: Replay): ReactNode {
  const again = replay(cause.talkId);
  return again && <button type="button" className="link" onClick={again}>Hear it again</button>;
}

/** Where a reason came from. It goes before the reason, which is told and not
 *  quoted: "she" is whoever they had been talking with. */
function sourceOf(cause: TurnStep["because"][number], names: Names): string {
  if (cause.agentId) return cause.talkId ? `After talking with ${names(cause.agentId).short}` : `After word from ${names(cause.agentId).short}`;
  return cause.kind === "news" ? "After the news" : cause.kind === "own" ? "Thinking it over" : "After what happened in town";
}

function TurnNow({ scene, landed, names, onOpenPerson, onHear }: { scene: TurnStep; landed: boolean; onHear: Replay } & Shared) {
  const who = names(scene.agentId);
  return (
    <>
      <div className="turn">
        <button type="button" className="line-face" onClick={() => onOpenPerson(scene.agentId)} aria-label={`About ${who.full}`}>
          <Face id={scene.agentId} option={landed ? scene.now : scene.was} size={56} />
        </button>
        <div>
          <Title text={landed ? scene.title : `What ${who.short} had heard`} />
          <p className="change">
            <Stance id={scene.was} />
            {landed && <><Icon name="arrow-right" size={13} title="to" /><Stance id={scene.now} /></>}
          </p>
        </div>
      </div>
      {scene.because.length > 0 && (
        <ul className="causes" aria-label="What the record gives as the reasons">
          {scene.because.slice(0, 3).map((c, i) => (
            <li key={i} className="cause">
              {c.agentId ? <Face id={c.agentId} size={24} /> : <span className="cause-mark"><Icon name={c.kind === "news" ? "news" : "journal"} size={14} /></span>}
              <div>
                <p className="where">{sourceOf(c, names)}{hearAgain(c, onHear)}</p>
                <p className={`prose cause-note${hung(typeset(c.note))}`}>{passage(typeset(c.note))}</p>
              </div>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function NewsNow({ scene, names, onOpenPerson, optionAt }: { scene: NewsStep } & Shared) {
  return (
    <>
      <p className="where">In the news</p>
      <h3 className="clipping">{heading(typeset(scene.headline))}</h3>
      {scene.reaction && <Says who={scene.reaction.agentId} text={scene.reaction.text} gloss={scene.reaction.gloss} at={scene.at} {...{ names, onOpenPerson, optionAt }} />}
    </>
  );
}

function Says({ who, text, gloss, at, names, onOpenPerson, optionAt }: { who: string; text: string; gloss?: string[]; at: number } & Shared) {
  return (
    <div className="line">
      <button type="button" className="line-face" onClick={() => onOpenPerson(who)} aria-label={`About ${names(who).full}`}>
        <Face id={who} option={optionAt(who, at)} size={34} />
      </button>
      <div>
        <p className="line-who">{names(who).short}</p>
        <p className="prose hung">{passage(quoted(text))}</p>
        {gloss && <p className="line-gloss">In English: {passage(gloss.join(" "))}</p>}
      </div>
    </div>
  );
}

function VoteNow({ scene, ...rest }: { scene: VoteStep } & Shared) {
  return (
    <>
      <p className="where">{!scene.eligible ? "Not on the rolls" : scene.absent ? "Away from the polls" : "At the polls"}</p>
      <Title text={scene.title} />
      {scene.reason && <Says who={scene.agentId} text={scene.reason} gloss={scene.gloss} at={scene.from} {...rest} />}
    </>
  );
}

function CountNow({ scene, votes, ...rest }: { scene: CountStep; votes: ReactNode } & Shared) {
  return (
    <>
      <Title text={scene.title} />
      {votes}
      {scene.closing.map((c) => <Says key={c.agentId} who={c.agentId} text={c.text} gloss={c.gloss} at={scene.to - 1} {...rest} />)}
    </>
  );
}

function Now({ told, live, heard, landed, votes, onHear, ...rest }: { told: Told; live: boolean; heard: number; landed: boolean; votes: ReactNode; onHear: Replay } & Shared) {
  const { scene } = told;
  return (
    <article className="now" data-live={live || undefined}>
      {scene.kind === "talk" ? <TalkNow scene={scene} where={whereOf(told)} heard={live ? heard : scene.lines.length} live={live} {...rest} />
        : scene.kind === "turn" ? <TurnNow scene={scene} landed={landed || !live} onHear={onHear} {...rest} />
        : scene.kind === "news" ? <NewsNow scene={scene} {...rest} />
        : scene.kind === "vote" ? <VoteNow scene={scene} {...rest} />
        : <CountNow scene={scene} votes={votes} {...rest} />}
    </article>
  );
}

/* ── What has happened ────────────────────────────────────── */

function whoOf(scene: StoryScene): string[] {
  switch (scene.kind) {
    case "talk": return scene.people;
    case "turn": case "vote": return [scene.agentId];
    default: return [];
  }
}

/** A cut names its scenes for what was said in them. Without one, that goes
 *  beside the place, or instead of it when the title has said where. */
const whereOf = ({ scene, index }: Told): string | null => {
  if (scene.kind !== "talk") return null;
  const place = typeset(scene.place);
  if (index !== undefined || !scene.topic || scene.title.includes(scene.topic)) return place;
  return scene.title.toLowerCase().includes(scene.place.toLowerCase()) ? scene.topic : `${place}: ${scene.topic}`;
};

const Row = memo(function Row({ told, optionAt, onGoTo }: { told: Told; optionAt: Shared["optionAt"]; onGoTo?: (told: Told) => void }) {
  const { scene } = told;
  const people = whoOf(scene);
  const title = heading(typeset(scene.kind === "news" ? scene.headline : scene.title));
  const inside = (
    <>
      <span className="row-faces">
        {people.length > 0
          ? people.slice(0, 3).map((id) => <Face key={id} id={id} option={scene.kind === "turn" ? scene.now : optionAt(id, scene.from)} size={28} />)
          : <span className="cause-mark"><Icon name={scene.kind === "news" ? "news" : "ballot"} size={15} /></span>}
      </span>
      <span className="row-text">
        <span className={`row-title${hung(title)}`}>{title}</span>
        {scene.kind === "turn" ? <span className="change"><Stance id={scene.was} /><Icon name="arrow-right" size={11} title="to" /><Stance id={scene.now} /></span>
          : scene.kind === "talk" ? <span className="where">{whereOf(told)}</span> : null}
      </span>
    </>
  );
  return (
    <li>
      {onGoTo
        ? <button type="button" className="row" onClick={() => onGoTo(told)} title="Go back to this">{inside}</button>
        : <div className="row">{inside}</div>}
    </li>
  );
});

/** A day in a few words, for when it is folded away. How many voted is for the
 *  count to say: only some of them are told of here. */
function gist(scenes: Told[]): string {
  const of = (kind: StoryScene["kind"]) => scenes.filter((t) => t.scene.kind === kind).length;
  const [talks, turns] = [of("talk"), of("turn")];
  const said: string[] = [];
  // Whatever comes first is written out, as at the head of any sentence.
  const add = (n: number, one: string, many: string) => { if (n > 0) said.push(`${(said.length === 0 ? Count : count)(n)} ${n === 1 ? one : many}`); };
  add(talks, "talk", "talks");
  add(turns, "change of mind", "changes of mind");
  if (of("vote") + of("count") > 0) said.push(said.length === 0 ? "The vote" : "the vote");
  return list(said);
}

/* ── The page ─────────────────────────────────────────────── */

export default function Story({ told, current, telling, heard, landed, day, dayOf, names, optionAt, onGoTo, onOpenPerson, votes, empty, ending }: StoryProps) {
  const [open, setOpen] = useState<ReadonlySet<number>>(new Set());
  const latest = told[told.length - 1];
  const shared = { names, optionAt, onOpenPerson };
  const days = useMemo(() => {
    const by = new Map<number | null, Told[]>();
    for (const t of told) by.set(t.day, [...(by.get(t.day) ?? []), t]);
    return [...by.entries()].reverse();
  }, [told]);
  // A recording without a calendar has one day, and that is today.
  const today = day ?? latest?.day ?? null;
  // The head of the page already counts the days to the vote.
  const { date, line: said } = dayOf(today);
  const countdown = useCountdown(date);
  const line = said && !/\bto the vote\b/.test(said) && said.replace(/\.$/, "") !== countdown ? said : null;
  const here = days.find(([d]) => d === today)?.[1] ?? [];
  const now = (telling && told.find((t) => t.key === telling)) || (latest && latest.day === today ? latest : null);
  const earlier = here.filter((t) => t !== now).reverse();
  const before = days.filter(([d]) => d !== today && d !== null);
  const hear: Replay = (talkId) => {
    const t = talkId ? told.find((x) => x.scene.kind === "talk" && x.scene.id === talkId) : undefined;
    return t && onGoTo ? () => onGoTo(t) : null;
  };

  return (
    <div className="story">
      {ending}
      {/* What a day is remembered for is only said once it is over. */}
      {line && <p className="day-head prose prose--told">{passage(typeset(line))}</p>}
      {now
        ? <Now key={now.key} told={now} live={now.key === current} heard={heard} landed={landed} votes={votes} onHear={hear} {...shared} />
        : told.length === 0 ? <div className="story-empty">{empty}</div>
        // Once the votes are counted, no day here is waiting for anything.
        : line || ending || told.some((t) => t.scene.kind === "count") ? null : <p className="story-quiet prose prose--told">Nothing out of the ordinary yet today.</p>}
      {earlier.length > 0 && (
        <section aria-label="Earlier today">
          <h3 className="story-when">Earlier today</h3>
          <ol className="rows">{earlier.map((t) => <Row key={t.key} told={t} optionAt={optionAt} onGoTo={onGoTo} />)}</ol>
        </section>
      )}
      {before.map(([d, scenes]) => {
        const info = dayOf(d);
        const shown = open.has(d as number);
        return (
          <details key={d} className="past-day" open={shown} onToggle={(e) => {
            const is = e.currentTarget.open;
            setOpen((s) => {
              if (s.has(d as number) === is) return s;
              const next = new Set(s);
              if (is) next.add(d as number); else next.delete(d as number);
              return next;
            });
          }}>
            <summary>
              <span className="past-day-name">{formatDate(info.date, { weekday: "long", month: "long" }) ?? `Day ${d}`}</span>
              <span className="where">{info.title ? typeset(info.title) : gist(scenes)}</span>
              <Icon name="chevron-down" size={14} className="fold-mark" />
            </summary>
            {shown && <ol className="rows">{[...scenes].reverse().map((t) => <Row key={t.key} told={t} optionAt={optionAt} onGoTo={onGoTo} />)}</ol>}
          </details>
        );
      })}
    </div>
  );
}
