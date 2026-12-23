"""
Finding the words for a turn the engine has already decided on.

Three sources, in this order of honesty: what the persona's own file says
they say, what the scenario's author wrote for an argument, and, for
neighbors only, the shared phrases in ``community/grammar.py``. A voice with
nothing of its own to say at some moment says nothing and nods.

A line has to answer the one before it. ``_cues`` reads what kind of moment
this is: a question has just been asked, somebody has said something hard,
these two have never talked. Whoever refers to an earlier talk uses the words
that were said in it.

Lines are chosen least-worn first, so nobody tells the same person the same
thing in the same words twice while there is another way to put it, and a
line heard around town this morning is not the first to come up again tonight.
Choices are seeded by the conversation, never by the clock.
"""

from __future__ import annotations

import random
import re
from collections.abc import Iterable
from dataclasses import dataclass

from backend.community import grammar, remarks
from backend.community.typeset import typeset
from backend.core.names import known_as, spoken_name
from backend.core.types import AgentState, ConversationRecord

from . import constants as C
from . import threads, ties
from .arguments import Argument
from .exchange import Turn
from .persuasion import Persuasion, lot

#: How often a point comes with a few words in front of it.
_LEAD_CHANCE = {
    "raise": 0.4,
    "wonder": 0.5,
    # These make no sense without: whose point it is, or how it hangs together.
    "tell_why": 1.0,
    "carry": 1.0,
    "add": 1.0,
    "weigh": 1.0,
    "come_back": 0.9,
}
_LEAD_USUAL = 0.6
#: ... when the moment asks for them: a stranger, a question, bad news.
_LEAD_CALLED_FOR = 0.7
#: Turns that answer one particular point, so a line written as the answer to
#: it comes before anything else, a voice's own line included.
_TO_THE_POINT = {"supply", "come_back", "answer"}
#: Turns that answer back. After something hard they are never bare.
_ANSWERS_BACK = {"counter", "answer", "doubt"}
#: Turns that take in what was said. After something hard a voice says soberly
#: that it is so (its ``concede`` lines), and keeps its jokes.
_TAKES_IT_IN = {"agree", "add", "grant", "take_note"}
#: How worn a line may be before someone looks for another way to say it.
_TOLD_OUT = 6
_HEARD_BEFORE = 2
_IDLE_MATCH = 3
#: How far a neighbor's own way of speaking comes before everybody's, and how
#: far a question written for the subject comes before one that fits anywhere.
_OWN_WAY = 0.35
_WRITTEN_FOR_IT = 2.0
#: How often a follow-up asks about the point itself, and not only "How so?"
_ON_THE_POINT = 0.65
#: How often someone picking up an earlier talk says what was said in it.
_QUOTES_IT = 0.75
#: How often a written voice answers small talk before it goes on its way.
_PLAYS_ALONG = 0.75
#: With this many lines for a manner, two people who share it share only some.
_A_FEW = 4
#: Having talked this often, people are used to each other.
_USED_TO = 3
#: What someone was doing this many hours ago is not what they are going back to.
_STILL_AT_IT = 4
#: "Take your time" is for someone with no answer, not for one who brings it.
_NO_HURRY = re.compile(r"\b(?:time|rush|hurry|clock|deadline|wait)\b")
#: The longest anyone quotes somebody else, in writing and out loud.
_QUOTED = 120
_QUOTED_ALOUD = 90


def _words(text: str) -> set[str]:
    return {w.rstrip("s") for w in re.findall(r"[a-z0-9$']{4,}", text.lower())}


def _key(line: str) -> str:
    """The longest stretch of a line that no name or argument is filled into."""
    return typeset(max(re.split(r"\{\w+\}", line), key=len))


def _sentences(text: str) -> list[str]:
    return re.split(r"(?<=[.!?…])\s+", text.strip())


def gist(text: str, limit: int = _QUOTED) -> str:
    """The first sentences of what somebody said, few enough to quote, or
    nothing. A quotation inside them drops to single marks."""
    kept = ""
    for sentence in _sentences(text):
        longer = f"{kept} {sentence}".strip()
        if len(longer) > limit:
            break
        kept = longer
    return kept.replace("“", "‘").replace("”", "’")


def recall(talks: list[ConversationRecord], argument_id: str, by: str) -> str | None:
    """How somebody last put a point in these talks, without the few words that
    came in front of it."""
    for talk in reversed(talks):
        for turn, line in zip(talk.turns, talk.dialogue.split("\n"), strict=False):
            if turn.get("argument") == argument_id and turn.get("by") == by:
                words = line.partition(": ")[2][turn.get("lead") or 0 :]
                if words:
                    return words
    return None


@dataclass(frozen=True)
class Spoken:
    """A line of the talk so far."""

    index: int
    by: str
    move: str
    argument: str | None
    text: str
    #: How much of it comes before the point itself.
    lead: int

    @property
    def is_hard(self) -> bool:
        """Whether it was hard to say. What it quotes, somebody else has said."""
        return grammar.HEAVY.search(self.text, self.lead) is not None


class Talking:
    """What a line needs to know about the talk it belongs to."""

    def __init__(
        self,
        talk_id: str,
        people: list[AgentState],
        hour: int,
        weather: str | None,
        town: str,
        lately: list[str] | None = None,
    ) -> None:
        self.id = talk_id
        self.people = {p.agent_id: p for p in people}
        self.hour = hour
        self.weather = weather
        self.town = town
        self.lately = lately or []  # what has been said around town these past days
        self.other: str = ""  # someone absent they are talking about
        self.errand: str | None = None  # the goal that brought the opener here
        self.away: str = ""  # the town a carried argument was heard in
        self.lines: list[Spoken] = []
        self.said: list[str] = []
        self.kept: list[str] = []  # the notes people have made on it so far
        # Turn -> how much of its line comes before the point itself. A turn a
        # model has put its own way is taken out: these are not its words.
        self.leads: dict[int, int] = {}

    def words_of(self, agent_id: str, argument_id: str | None) -> str:
        """How somebody put a point in this talk, short enough to quote: this
        one if they made it, or else the last they made."""
        made = [x for x in self.lines if x.by == agent_id and x.argument and x.index in self.leads]
        made.sort(key=lambda x: (x.argument == argument_id, x.index))
        return gist(made[-1].text[made[-1].lead :]) if made else ""


class Words:
    def __init__(self, scenario, mind: Persuasion, community: dict, names: dict[str, str]) -> None:
        self.scenario = scenario
        self.mind = mind
        self.names = names
        towns = community.get("towns") or {}
        self.town_talk = {
            t: [typeset(x) for x in (towns.get(t) or {}).get("small_talk", [])]
            for t in scenario.towns
        }

    def called(self, agent_id: str | None) -> str:
        """What people call them to their face."""
        return spoken_name(self.names.get(agent_id or "", ""))

    def known(self, agent_id: str | None) -> str:
        """What people call them when they are not there."""
        return known_as(self.names.get(agent_id or "", ""))

    # ── The moment ───────────────────────────────────────────────────────

    def _cues(self, turn: Turn, speaker: AgentState, talk: Talking) -> list[str]:
        """What kind of moment this is (see ``grammar.py``): what has just been
        said comes first, then who these two are to each other, then the rest."""
        cues = []
        last = talk.lines[-1] if talk.lines else None
        if last is not None and last.by != turn.by:
            after = {"small_talk": "banter", "be_kind": "owned", "ask": "pressed"}
            cues.append(after.get(last.move, ""))
            # People part, and change the subject, with the whole talk in mind.
            whole = turn.move in ("part", "small_talk")
            if any(x.is_hard for x in (talk.lines if whole else [last])):
                cues.append("heavy")
            if last.text.endswith("?"):
                cues.append("asked")
        if self._argues_with_themselves(turn, talk):
            cues.insert(0, "torn")
        other = talk.people.get(turn.to or "")
        if other is not None:
            known = speaker.contacts.get(other.agent_id)
            times = known.times if known else 0
            if not times and ties.declared(speaker, other) is None:
                cues.append("strangers")
            elif times >= _USED_TO:
                cues.append("again")
        cues.append(self.manner(speaker.agent_id))
        cues.append("morning" if talk.hour < 11 else "evening" if talk.hour >= 17 else "")
        cues.append(talk.weather or "")
        return [cue for cue in cues if cue]

    def _argues_with_themselves(self, turn: Turn, talk: Talking) -> bool:
        """Someone undecided may be asked for the very point they just answered."""
        library = self.mind.library
        before = next((x for x in reversed(talk.lines) if x.by == turn.by and x.argument), None)
        said = library.get(before.argument) if before else None
        if said is None or turn.argument is None or turn.move != "tell":
            return False
        return library.meets(said, turn.argument) or library.meets(turn.argument, said)

    @staticmethod
    def manner(agent_id: str) -> str:
        """How a neighbor talks, by lot."""
        return grammar.MANNERS[int(lot(agent_id, "manner"), 16) % len(grammar.MANNERS)]

    # ── Choosing ─────────────────────────────────────────────────────────

    @staticmethod
    def _worn(line: str, talk: Talking, speaker: AgentState) -> int:
        """How tired a line is here: said in this talk, said by them before, or
        heard by anyone present."""
        key = _key(line)
        score = 100 * sum(key in said for said in talk.said)
        for person in talk.people.values():
            weight = 2 if person is speaker else 1
            score += weight * sum(key in record.dialogue for record in person.conversations)
        return score

    @staticmethod
    def _going_round(line: str, talk: Talking) -> int:
        key = _key(line)
        return sum(key in dialogue for dialogue in talk.lately)

    def _pick(
        self,
        lines: Iterable[str],
        talk: Talking,
        speaker: AgentState,
        rng: random.Random,
        others: Iterable[str] = (),
        behind: float = _OWN_WAY,
    ) -> str:
        """The least worn of these. ``others`` will do as well, but come second,
        this far ``behind``."""
        rows = [(line, 0.0) for line in lines]
        rows += [(line, behind) for line in others if (line, 0.0) not in rows]
        scored = [
            (
                self._worn(line, talk, speaker)
                + 2 * self._going_round(line, talk)
                + second
                + rng.random(),
                line,
            )
            for line, second in rows
        ]
        return min(scored)[1]

    def _discreet(self, lines, talk: Talking, speaker: AgentState) -> list[str]:
        """Nobody talks about someone to their face as if they were not there."""
        here = {self.called(i) for i in talk.people if i != speaker.agent_id}
        return [x for x in lines if not any(re.search(rf"\b{re.escape(n)}\b", x) for n in here)]

    # ── An argument, in someone's mouth ──────────────────────────────────

    def _own(self, speaker: AgentState, argument: Argument, talk: Talking) -> list[str]:
        """The persona's own way of making this point, if it has one."""
        definition = speaker.definition
        lines = definition.says.arguments.get(argument.id, [])
        if not lines and not definition.says.arguments:
            wanted = _words(" ".join([argument.claim, argument.short, *argument.say]))
            lines = [t for t in definition.idle_thoughts if len(wanted & _words(t)) >= _IDLE_MATCH]
        return self._discreet(lines, talk, speaker)

    def _point(
        self, turn: Turn, speaker: AgentState, talk: Talking, rng: random.Random
    ) -> tuple[str, bool]:
        """The point itself, and whether it was written as the reply to
        ``turn.answers`` (such a line needs no words in front of it)."""
        argument = turn.argument
        reply = argument.answers.get(turn.answers.id, ()) if turn.answers else ()
        if reply:
            line = self._pick(reply, talk, speaker, rng)
            stale = self._worn(line, talk, speaker) + self._going_round(line, talk)
            reply = line if stale < _HEARD_BEFORE else ""
        if speaker.definition.tier == "voice" and not (reply and turn.move in _TO_THE_POINT):
            own = self._own(speaker, argument, talk)
            fresh = [line for line in own if self._worn(line, talk, speaker) < _TOLD_OUT]
            if fresh:
                return self._pick(fresh, talk, speaker, rng), False
        if reply:
            return reply, True
        return self._pick(argument.say, talk, speaker, rng), False

    def _follow_up(self, turn: Turn, speaker: AgentState, talk: Talking) -> tuple[str, ...]:
        """Questions about what they are going to be told next: the scenario's
        own, for the reason the other one still has to give."""
        library = self.mind.library
        first = next((x.argument for x in talk.lines if x.argument), None)
        point, asked = library.get(first), talk.people.get(turn.to or "")
        if point is None or asked is None:
            return ()
        more = self.mind.another(asked, point, speaker, C.ADD_FLOOR, same_subject=True) or point
        return tuple(x for x in more.ask if not self._worn(x, talk, speaker))

    # ── What was said before ─────────────────────────────────────────────

    def _earlier(self, turn: Turn, speaker: AgentState, talk: Talking) -> tuple[str, bool]:
        """What an unfinished conversation was about, in the words it was put,
        and whether they were the speaker's own (something they are still not
        sure of)."""
        point = turn.answers if turn.move == "come_back" else turn.about
        if point is None or turn.move not in ("ask_for_help", "come_back", "own_up"):
            return "", False
        them = turn.to
        if turn.move == "ask_for_help":
            question = threads.open_question(speaker)
            them = question.other if question else None
        heard = recall(speaker.conversations, point.id, them) if them else None
        if heard:
            return gist(heard, _QUOTED_ALOUD), False
        own = recall(speaker.conversations, point.id, speaker.agent_id)
        if own is None:
            return "", False
        last = _sentences(own)[-1]
        return gist(last if last.endswith("?") else own, _QUOTED_ALOUD), True

    # ── A turn ───────────────────────────────────────────────────────────

    def line(self, turn: Turn, index: int, talk: Talking) -> str | None:
        """What is said on this turn, or None for a turn that is only a gesture."""
        speaker = talk.people[turn.by]
        rng = random.Random(f"{talk.id}|{index}|{turn.move}")
        earlier, mine = self._earlier(turn, speaker, talk)
        cues = [*(["mine"] if mine else []), *self._cues(turn, speaker, talk)]
        slots = self._slots(turn, talk, earlier)
        if speaker.definition.tier == "voice":
            lead, said = self._voice(turn, speaker, talk, rng, cues, slots)
        else:
            lead, said = self._neighbor(turn, speaker, talk, rng, cues, slots)
        lead, said = (typeset(self._fill(part or "", slots)) for part in (lead, said))
        text = f"{lead} {said}".strip()
        if not text:
            return None
        before = len(lead) + 1 if lead and said else 0
        argument = turn.argument.id if turn.argument else None
        talk.lines.append(Spoken(index, turn.by, turn.move, argument, text, before))
        talk.leads[index] = before
        talk.said.append(text)
        return text

    def _slots(self, turn: Turn, talk: Talking, earlier: str) -> dict[str, str]:
        hour = talk.hour
        argument = turn.about or turn.argument
        return {
            "first": self.called(turn.to),
            "other": talk.other,
            "who": self.known(turn.credit),
            "said": earlier,
            "short": argument.short if argument else "",
            "place": talk.away,
            "hello": "Morning" if hour < 12 else "Afternoon" if hour < 17 else "Evening",
        }

    @staticmethod
    def _fill(text: str, slots: dict[str, str]) -> str:
        return re.sub(r"\{(\w+)\}", lambda m: slots.get(m.group(1), ""), text)

    # ── A neighbor ───────────────────────────────────────────────────────

    def _neighbor(
        self,
        turn: Turn,
        speaker: AgentState,
        talk: Talking,
        rng: random.Random,
        cues: list[str],
        slots: dict[str, str],
    ) -> tuple[str | None, str | None]:
        """(the words in front, the point), for someone who speaks from the
        phrase book."""
        move = grammar.MOVES[turn.move]

        def book(lines: tuple[str, ...], more: tuple[str, ...] = ()) -> str | None:
            return self._from_the_book(move, lines, more, turn, speaker, talk, rng, cues, slots)

        if turn.move == "small_talk":
            return None, self._small_talk(speaker, talk, rng, cues)
        if turn.move == "part":
            back = self._back(talk, speaker, rng) if "banter" in cues else None
            doing = remarks.off_to(_doing(speaker, talk.hour))
            return None, back or book(move.lines, doing)
        if turn.move == "ask":
            questions = self._follow_up(turn, speaker, talk)
            if questions and rng.random() < _ON_THE_POINT:
                return None, self._pick(questions, talk, speaker, rng)
        if turn.argument is None:
            return None, book(move.lines)
        if turn.move == "wonder":
            if not turn.argument.ask:
                return None, self._pick(move.lines, talk, speaker, rng)
            said, whole = self._pick(turn.argument.ask, talk, speaker, rng), False
        else:
            said, whole = self._point(turn, speaker, talk, rng)
        if rng.random() >= self._wants_a_lead(turn, cues, whole):
            return None, said
        subject = turn.about.subject if turn.about else turn.argument.subject
        # Nobody changes the subject lightly on something that was hard to say.
        aside = move.elsewhere and subject != turn.argument.subject and "heavy" not in cues
        return (self._pick(move.elsewhere, talk, speaker, rng) if aside else book(move.leads)), said

    @staticmethod
    def _wants_a_lead(turn: Turn, cues: list[str], whole: bool) -> float:
        """The odds of a few words in front. A line written as the reply needs
        none, unless what it replies to was hard to say."""
        if "torn" in cues:
            return 1.0
        if "heavy" in cues and turn.move in _ANSWERS_BACK:
            return 1.0
        if whole and turn.move != "come_back":
            return 0.0
        if turn.move == "wonder" and "asked" in cues:
            return 1.0
        usual = _LEAD_CHANCE.get(turn.move, _LEAD_USUAL)
        if "strangers" in cues and "strangers" in grammar.MOVES[turn.move].instead:
            return max(usual, _LEAD_CALLED_FOR)
        return usual / 2 if "pressed" in cues else usual

    def _from_the_book(
        self,
        move: grammar.Move,
        lines: tuple[str, ...],
        more: tuple[str, ...],
        turn: Turn,
        speaker: AgentState,
        talk: Talking,
        rng: random.Random,
        cues: list[str],
        slots: dict[str, str],
    ) -> str | None:
        """A phrase for this moment, in this neighbor's own manner when there is
        one. ``more`` is what only this neighbor would say."""

        def sayable(pool: Iterable[str]) -> list[str]:
            return [x for x in pool if all(slots.get(s) for s in re.findall(r"\{(\w+)\}", x))]

        instead = next((move.instead[c] for c in cues if c in move.instead), None)
        special = sayable(instead or ())
        if special:
            return self._pick(special, talk, speaker, rng)
        own = sayable([*more, *(x for cue in cues for x in _theirs(speaker, move, cue))])
        usual = sayable(lines)
        quoting = [x for x in usual if "{said}" in x]
        # Nobody can help with an argument they have not been told.
        if quoting and (turn.move == "ask_for_help" or rng.random() < _QUOTES_IT):
            own, usual = [], quoting
        if not own and not usual:
            return None
        return self._pick(own, talk, speaker, rng, others=usual)

    def _small_talk(
        self, speaker: AgentState, talk: Talking, rng: random.Random, cues: list[str]
    ) -> str:
        """Something with nothing at stake: what the town is talking about and
        what happened at work first, then whatever anybody says."""
        pool = remarks.SMALL_TALK
        if "heavy" in cues:
            return self._pick([line for line, _ in pool["gentle"]], talk, speaker, rng)
        work = remarks.about_work(speaker.definition.occupation) if talk.hour >= 12 else ()
        own = [*self.town_talk.get(talk.town, []), *(line for line, _ in work)]
        usual = [line for cue in ("any", *cues) for line, _ in pool.get(cue, ())]
        if talk.lines and talk.lines[-1].move == "accept":
            # Nobody is going to answer: they have made up, and that is the end of it.
            own, usual = ([x for x in lines if not x.endswith("?")] for lines in (own, usual))
        return self._pick(own, talk, speaker, rng, others=usual)

    def _back(self, talk: Talking, speaker: AgentState, rng: random.Random) -> str:
        """What comes back to a piece of small talk."""
        said = talk.lines[-1].text
        lines = remarks.coming_back(said)
        lines = lines or remarks.COMING_BACK["asked" if said.endswith("?") else "said"]
        return self._pick(lines, talk, speaker, rng)

    # ── A written voice ──────────────────────────────────────────────────

    def _voice(
        self,
        turn: Turn,
        speaker: AgentState,
        talk: Talking,
        rng: random.Random,
        cues: list[str],
        slots: dict[str, str],
    ) -> tuple[str | None, str | None]:
        """The same for a written voice, from its own lines or not at all."""
        says, moment = speaker.definition.says, grammar.MOVES[turn.move].moment
        if turn.move == "seek_out":
            errand = says.errands.get(talk.errand or "")
            return None, errand.say if errand else None
        if "banter" in cues and turn.move == "part" and rng.random() < _PLAYS_ALONG:
            moment = "listen"
        elif "heavy" in cues and turn.move in _TAKES_IT_IN:
            moment = "concede"
        elif "asked" in cues and turn.move == "take_note":
            moment = "agree"  # handed a question to give back, not a fact

        def mine(which: str) -> str | None:
            own = self._discreet(says.moves.get(which, []), talk, speaker)
            if turn.move == "be_kind":
                own = [x for x in own if not _NO_HURRY.search(x)] or own
            return self._pick(own, talk, speaker, rng) if own else None

        if turn.move == "wonder":
            return self._voice_wonders(turn, speaker, talk, rng, cues, mine)
        if turn.move == "ask":
            questions = self._follow_up(turn, speaker, talk)
            if questions and rng.random() < _ON_THE_POINT:
                return None, self._pick(questions, talk, speaker, rng)
        if turn.move == "ask_for_help":
            return None, self._voice_stuck(speaker, talk, rng, cues, slots)
        lead = mine(moment or "") or ("You were right." if turn.move == "own_up" else None)
        quoted = "You said, “{said}”" if slots["said"] and rng.random() < _QUOTES_IT else ""
        if turn.argument is None:
            return None, f"{quoted} {lead or ''}".strip() or None
        said, whole = self._point(turn, speaker, talk, rng)
        if turn.credit:
            return f"It was {self.known(turn.credit)}.", said
        if lead and _said_already(lead, said):
            lead = None
        elif "heavy" in cues and turn.move in _ANSWERS_BACK:
            lead = None  # "Nah." is no way to answer that
        elif "asked" in cues and turn.move == "weigh":
            lead = None  # nor is "You're right" an answer to a question
        elif whole and turn.move != "come_back":
            lead = None
        elif turn.answers is None and turn.move != "add" and rng.random() >= _LEAD_USUAL:
            lead = None
        return f"{quoted} {lead or ''}".strip() or None, said

    def _voice_wonders(
        self, turn: Turn, speaker: AgentState, talk: Talking, rng: random.Random, cues, mine
    ) -> tuple[str | None, str | None]:
        """They say what is on their mind, and then either ask the scenario's
        question on the subject or own up to not having decided."""
        own = self._own(speaker, turn.argument, talk)
        about = self._pick(own, talk, speaker, rng) if own else ""
        lead = mine("wavering") if "asked" in cues else None
        if about.endswith("?") or (lead and about):
            return lead, about
        # Something hard is no place for a joke about not having decided.
        light = about and not grammar.HEAVY.search(about)
        others = speaker.definition.says.moves.get("wavering", []) if light else ()
        questions = turn.argument.ask or (() if about else ("“{short}.”",))
        if not questions and not others:
            return lead, about
        after = self._pick(questions, talk, speaker, rng, others=others, behind=_WRITTEN_FOR_IT)
        return lead, f"{about} {after}".strip()

    def _voice_stuck(
        self,
        speaker: AgentState,
        talk: Talking,
        rng: random.Random,
        cues: list[str],
        slots: dict[str, str],
    ) -> str | None:
        """Telling a friend what had them stuck. Their own line says that somebody
        told them; a question of their own is only passed on."""
        if "mine" in cues:
            did = "asked" if slots["said"].endswith("?") else "told"
            return f"I {did} {{other}}, “{{said}}” I still don’t know."
        own = self._discreet(speaker.definition.says.moves.get("seek", []), talk, speaker)
        if not own:
            return None
        slots["short"] = (slots["said"] or f"{slots['short']}.").removesuffix(".")
        return self._pick(own, talk, speaker, rng)


def _said_already(lead: str, said: str) -> bool:
    """A pet phrase that is in the line anyway: "Frankly, no. Frankly, ..."."""
    if lead.rstrip(".!?,").casefold() in said.casefold():
        return True
    begins = [re.match(r"[\w’' ]+,", text.casefold()) for text in (lead, said)]
    return all(begins) and begins[0].group() == begins[1].group()


def _theirs(agent: AgentState, move: grammar.Move, cue: str) -> list[str]:
    """What a cue adds for this neighbor. Of the lines for a manner everyone has
    a few that are theirs, so that a joke belongs to somebody."""
    lines = move.also.get(cue, ())
    if cue not in grammar.MANNERS or len(lines) < _A_FEW:
        return list(lines)
    return sorted(lines, key=lambda line: lot(agent.agent_id, line))[: (len(lines) + 1) // 2]


def _doing(agent: AgentState, hour: int) -> str:
    """What someone's routine has them at around this hour, if anything."""
    begun = [
        (at, str(stop.get("activity", "")))
        for stop in agent.definition.routine
        if (at := int(str(stop["time"]).partition(":")[0])) <= hour <= at + _STILL_AT_IT
    ]
    return begun[-1][1] if begun else ""
