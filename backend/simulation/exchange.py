"""
What happens in a conversation, before anyone has found the words.

``plan`` decides the moves: who raises what, whether the other one has an
answer, who cuts in, how it ends. It reads what these people actually hold
and changes nothing, so the same meeting always goes the same way and the
engine, not a model, decides who persuades whom. Words come later
(``words.py``), and what each line does to the people hearing it lands as it
is spoken (``talk.py``).

Two people carry a talk: the *maker* puts a point, the *hearer* deals with it.
Usually the maker opened. On an errand it is the other way round: someone
came to ask, and the person they came to see makes the case.
"""

from __future__ import annotations

import random
from dataclasses import dataclass, field

from backend.core.types import AgentState

from . import constants as C
from . import threads, ties
from .arguments import Argument
from .attribution import what_turned
from .encounters import Encounter
from .persuasion import Persuasion


@dataclass
class Turn:
    by: str
    move: str
    to: str | None = None
    #: The argument this turn makes, and lands on everyone listening.
    argument: Argument | None = None
    #: The argument it answers, if it answers one.
    answers: Argument | None = None
    #: An argument it only talks about (a question, a concession): no push.
    about: Argument | None = None
    #: Whoever first made the point to the speaker, when they say so.
    credit: str | None = None
    #: How hard the argument lands, and how much of an answer it is.
    weight: float = 1.0
    force: float = 1.0


@dataclass
class Question:
    """A point somebody will walk away with."""

    owner: str
    asker: str
    argument: Argument


@dataclass
class Exchange:
    turns: list[Turn] = field(default_factory=list)
    matter: Argument | None = None
    #: Left open if the talk gets that far.
    question: Question | None = None
    #: A listener who spoke up against two people who agreed.
    dissenter: str | None = None
    quarrel: bool = False


def plan(mind: Persuasion, meeting: Encounter, round_num: int) -> Exchange:
    a, b = meeting.members[:2]
    scenario_id = mind.model.scenario.id
    rng = random.Random(f"{scenario_id}|{round_num}|play|{a.agent_id}|{b.agent_id}")
    return _Plan(mind, meeting, round_num, rng).run()


class _Plan:
    def __init__(self, mind: Persuasion, meeting: Encounter, round_num: int, rng) -> None:
        self.mind, self.meeting, self.round, self.rng = mind, meeting, round_num, rng
        self.a, self.b = meeting.members[:2]
        self.listeners = meeting.members[2:]
        self.out = Exchange()

    # ── Small helpers ────────────────────────────────────────────────────

    def say(self, by: AgentState, move: str, to: AgentState | None = None, **rest) -> None:
        if self.spoke_last(by) and "argument" not in rest:
            return  # they have just had the floor, and this was only a closing word
        self.out.turns.append(Turn(by.agent_id, move, to.agent_id if to else None, **rest))

    def spoke_last(self, person: AgentState) -> bool:
        return bool(self.out.turns) and self.out.turns[-1].by == person.agent_id

    def chance(self, p: float) -> bool:
        return self.rng.random() < p

    def decided(self, person: AgentState) -> bool:
        return self.mind.stance(person) != self.mind.undecided

    def agrees(self, person: AgentState, argument: Argument) -> bool:
        return self.decided(person) and self.mind.library.favours(
            argument, self.mind.stance(person)
        )

    def leave_open(self, owner: AgentState, asker: AgentState, point: Argument, p: float) -> None:
        if self.out.question is None and threads.cares(self.mind, owner, point) and self.chance(p):
            self.out.question = Question(owner.agent_id, asker.agent_id, point)

    # ── Openings ─────────────────────────────────────────────────────────

    def run(self) -> Exchange:
        kind, thread = self.meeting.kind, self.meeting.thread
        if kind == "repair":
            self.say(self.a, "make_peace", self.b)
            self.say(self.b, "accept", self.a)
            self.say(self.a, "small_talk", self.b)
        elif kind == "homework":
            self._homework(thread)
        elif kind == "return" and thread.status == "came_round":
            point = self.mind.library.get(thread.argument_id)
            self.out.matter = point
            self.say(self.a, "own_up", self.b, about=point)
            self.say(self.b, "be_kind", self.a)
            self.say(self.a, "part", self.b)
        elif kind == "return":
            reply = self.mind.library.get(thread.reply_id)
            asked = self.mind.library.get(thread.argument_id)
            self.out.matter = reply
            self.say(self.a, "come_back", self.b, argument=reply, answers=asked)
            self._debate(self.a, self.b, reply)
        else:
            self._talk(thread)
        return self.out

    def _homework(self, thread) -> None:
        asked = self.mind.library.get(thread.argument_id)
        used = ties.told(self.a, thread.other)
        reply = self.mind.counter(self.b, asked, skip=used)
        self.out.matter = asked
        self.say(self.a, "ask_for_help", self.b, about=asked)
        self.say(self.b, "supply", self.a, argument=reply, answers=asked)
        self._cut_in(self.b, self.a, asked)
        self.say(self.a, "take_note", self.b)

    def _talk(self, errand) -> None:
        a, b = self.a, self.b
        if errand is not None and self.meeting.why == "errand":
            answer = self._what_they_came_for(errand, b, a)
            if answer is not None:
                self.say(a, "seek_out", b, about=answer)
                self._make(b, a, "tell", answer)
                return
        if self.meeting.why == "curious" and self._ask_about(a, b):
            return
        carried = [row[0] for row in a.pending_topics] if a.definition.town == self._town() else []
        point = self.mind.opening(a, b, self.rng, carried=carried)
        if point is None:
            self.say(a, "small_talk", b)
            self.say(b, "part", a)
        elif not self.decided(a):
            self._make(a, b, "wonder", point, C.WONDER_WEIGHT)
        else:
            self._make(a, b, "carry" if point.id in carried else "raise", point)

    def _what_they_came_for(self, errand, b: AgentState, a: AgentState) -> Argument | None:
        """The very argument they were sent to ask about, if ``b`` would make it
        (it is their side's, or they have their own words for it); otherwise the
        best ``b`` has to say near the subject."""
        asked = self.mind.library.get(errand.argument_id)
        if asked is not None and self.mind.sayable(b, asked):
            theirs = asked.id in b.definition.says.arguments
            if theirs or not self.decided(b) or self.agrees(b, asked):
                if self.mind.strength(b, asked) > 0.0:
                    return asked
        return self.mind.opening(b, a, self.rng, issue=errand.issue, plainly=True)

    def _ask_about(self, a: AgentState, b: AgentState) -> bool:
        """Curious people ask: what turned someone, or where they stand."""
        entry = what_turned(self.mind.model, b, self.round)
        cause = self.mind.library.get(entry.argument_id) if entry else None
        if cause is not None and self.mind.sayable(b, cause) and entry.agent_id != a.agent_id:
            self.say(a, "ask_why", b)
            self._make(b, a, "tell_why", cause, credit=entry.agent_id)
            return True
        point = self.mind.opening(b, a, self.rng, plainly=True) if self.decided(a) else None
        if point is None:
            return False
        self.say(a, "sound_out", b)
        if self.decided(b):
            self._make(b, a, "tell", point)
        else:
            self._make(b, a, "wonder", point, C.WONDER_WEIGHT)
        return True

    def _town(self) -> str:
        return self.a.current_town or self.a.definition.town

    def _make(
        self,
        maker: AgentState,
        hearer: AgentState,
        move: str,
        point: Argument,
        weight: float = 1.0,
        credit: str | None = None,
    ) -> None:
        self.out.matter = point
        self.say(maker, move, hearer, argument=point, weight=weight, credit=credit)
        self._debate(maker, hearer, point)

    # ── The middle ───────────────────────────────────────────────────────

    def _debate(self, maker: AgentState, hearer: AgentState, point: Argument) -> None:
        if self.decided(hearer) and not self.agrees(hearer, point):
            self._other_side(maker, hearer, point)
        elif not self.decided(maker):
            self._question(maker, hearer, point)
        elif self.decided(hearer):
            self._same_side(maker, hearer, point)
        else:
            self._on_the_fence(maker, hearer, point)

    def _question(self, asker: AgentState, other: AgentState, point: Argument) -> None:
        """Someone undecided has asked an honest question of someone who will
        not argue: they are told, or the two of them are stuck together."""
        soft = C.WONDER_WEIGHT
        if self.decided(other):
            told = (
                point
                if self.mind.sayable(other, point)
                else self.mind.another(other, point, asker, 0.0, same_subject=True)
            )
            if told:
                self.say(other, "tell", asker, argument=told)
            else:
                self.say(other, "agree", asker)
        else:
            doubt = self.mind.counter(other, point, asker.agent_id)
            if doubt is None or not self.chance(C.REPLY_CHANCE):
                self.say(other, "no_answer", asker, about=point)
                self._cut_in(asker, other, point)
                self.say(asker, "leave_it", other)
                return
            self.say(other, "doubt", asker, argument=doubt, answers=point, weight=soft, force=soft)
        self._cut_in(other, asker, point)
        self.say(asker, "grant", other, about=point)
        self.leave_open(asker, other, point, C.QUESTION_CHANCE_UNSURE)

    def _same_side(self, maker: AgentState, hearer: AgentState, point: Argument) -> None:
        # Only the phrase book has words for changing the subject, so a written
        # voice adds to what was said or just agrees.
        written = hearer.definition.tier == "voice"
        more = self.mind.another(hearer, point, maker, C.ADD_FLOOR, same_subject=written)
        same = more is not None and more.subject == point.subject
        if more and self.chance(C.ADD_CHANCE if same else C.ADD_ELSEWHERE_CHANCE):
            self.say(hearer, "add", maker, argument=more, about=point)
        else:
            self.say(hearer, "agree", maker)
            if not self.listeners and self.chance(C.DRIFT_CHANCE):
                # With nothing left to settle, people get on to other things.
                self.say(maker, "small_talk", hearer)
                self.say(hearer, "part", maker)
                return
        self._cut_in(maker, hearer, point)
        self._face_the_dissenter(maker, point)
        goes, stays = (hearer, maker) if self.spoke_last(maker) else (maker, hearer)
        self.say(goes, "part", stays)

    def _face_the_dissenter(self, maker: AgentState, point: Argument) -> None:
        """Two people agreeing, and somebody at the table who does not: they are
        owed an answer like anyone else."""
        last = self.out.turns[-1]
        if last.move != "chime_in" or self.agrees(self.listeners[0], point):
            return
        one = self.listeners[0]
        self.out.dissenter = one.agent_id
        said = [t.argument.id for t in self.out.turns if t.argument]
        back = self.mind.counter(maker, last.argument, one.agent_id, skip=said)
        if back and self.chance(C.REPLY_CHANCE):
            self.say(maker, "answer", one, argument=back, answers=last.argument)
        else:
            self.say(maker, "hold", one)

    def _on_the_fence(self, maker: AgentState, hearer: AgentState, point: Argument) -> None:
        doubt = self.mind.counter(hearer, point, maker.agent_id)
        # What they would say if pressed on it: it has to be about the same thing.
        more = self.mind.another(maker, point, hearer, C.ADD_FLOOR, same_subject=True)
        if doubt and self.chance(C.REPLY_CHANCE):
            # Undecided is not empty-handed: they have heard something too.
            soft = C.WONDER_WEIGHT
            self.say(hearer, "doubt", maker, argument=doubt, answers=point, weight=soft, force=soft)
            back = self.mind.counter(maker, doubt, hearer.agent_id, skip=[point.id])
            if back is None:
                self.say(maker, "no_answer", hearer, about=doubt)
                self._cut_in(maker, hearer, point)
                self.say(hearer, "leave_it", maker)
                self.leave_open(maker, hearer, doubt, C.QUESTION_CHANCE)
                return
            self.say(maker, "answer", hearer, argument=back, answers=doubt)
        elif more and self.chance(C.REPLY_CHANCE):
            self.say(hearer, "ask", maker)
            self.say(maker, "tell", hearer, argument=more)
        self._cut_in(maker, hearer, point)
        self.say(hearer, "grant", maker, about=point)
        self.leave_open(hearer, maker, point, C.QUESTION_CHANCE_UNSURE)

    def _other_side(self, maker: AgentState, hearer: AgentState, point: Argument) -> None:
        reply = self.mind.counter(hearer, point, maker.agent_id)
        direct = reply is not None
        if reply is None and self.chance(C.WEIGH_CHANCE):
            reply = self.mind.trade_off(hearer, point, maker.agent_id)
        if reply is None:
            self.say(hearer, "no_answer", maker, about=point)
            self._cut_in(maker, hearer, point)
            self.say(maker, "leave_it", hearer)
            self.leave_open(hearer, maker, point, C.QUESTION_CHANCE)
            return
        self.say(
            hearer,
            "counter" if direct else "weigh",
            maker,
            argument=reply,
            answers=point,
            force=1.0 if direct else C.WEIGH,
        )
        if self.decided(maker) and self.chance(self._heat(maker, hearer)):
            self.out.quarrel = True
            self.say(maker, "snap", hearer)
            self.say(hearer, "walk_off", maker)
            return
        self._cut_in(maker, hearer, point)
        if self.spoke_last(maker):
            # They have been busy with somebody else's question.
            self.say(hearer, "hold", maker)
            return
        back = self.mind.counter(maker, reply, hearer.agent_id, skip=[point.id])
        if back and self.chance(C.REPLY_CHANCE):
            self.say(maker, "answer", hearer, argument=back, answers=reply)
            self.say(hearer, "hold", maker)
        elif not self.decided(maker):
            self.say(maker, "grant", hearer, about=reply)
        else:
            last = self.out.turns[-1]
            if last.move == "chime_in" and last.to == hearer.agent_id:
                # Whoever was spoken to last has the last word.
                self.say(hearer, "hold", self.listeners[0])
            else:
                self.say(maker, "hold", hearer)
            if direct:
                self.leave_open(maker, hearer, reply, C.QUESTION_CHANCE_REBUTTED)

    def _heat(self, a: AgentState, b: AgentState) -> float:
        sure = 1.0
        for person in (a, b):
            sure *= self.mind.model.readout(person.beliefs).confidence / 100.0
        return C.QUARREL_BASE + C.QUARREL_HEAT * sure * (1.0 - ties.tie(a, b))

    def _cut_in(self, maker: AgentState, hearer: AgentState, point: Argument) -> None:
        """One listener may speak up. The rest nod."""
        if not self.listeners:
            return
        one = self.listeners[0]
        # They speak to whoever they disagree with, if they disagree with anyone.
        target = hearer if self.agrees(one, point) else maker
        if not self.decided(one):
            more = self.mind.another(target, point, one, C.ADD_FLOOR, same_subject=True)
            if more is None and target is maker and self.decided(maker):
                more = point
            if more and self.chance(C.CHIME_CHANCE):
                self.say(one, "ask", target)
                self.say(target, "tell", one, argument=more)
            return
        heard = [t.argument for t in self.out.turns if t.argument]
        library = self.mind.library

        def to_the_point(x: Argument) -> bool:
            """More of what has just been said, or an answer to it."""
            if x in heard or not library.favours(x, self.mind.stance(one)):
                return False
            more = x.subject == point.subject and (x.option, x.sign) == (point.option, point.sign)
            return more or any(library.meets(x, h) for h in heard)

        own = self.mind.usable(one, to_the_point, C.CHIME_FLOOR, target.agent_id)
        if own and self.chance(C.CHIME_CHANCE):
            met = next((h for h in reversed(heard) if library.meets(own[0], h)), None)
            self.say(one, "chime_in", target, argument=own[0], answers=met)
