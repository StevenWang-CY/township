"""
What an argument does to a person.

A resident holds each argument with some strength, and it may have been
answered for them. Hearing one raises the first, hearing a good answer raises
the second, and only the *change* in the whole case on an issue moves their
utilities. So reasons wear out: the tenth hearing adds next to nothing, five
arguments on one issue are worth no more than the issue is, and a town cannot
be talked round by repetition.

``Persuasion`` binds a scenario's influence model and argument library; all
state is on the ``AgentState`` passed in.
"""

from __future__ import annotations

import hashlib
import math
from collections.abc import Callable, Iterable

from backend.core.types import AgentState, HeldArgument, LedgerEntry

from . import constants as C
from . import ties
from .arguments import Argument, ArgumentLibrary, Cell
from .influence import InfluenceModel, Readout


def lot(*parts: object) -> str:
    """A stable stand-in for chance, to settle ties without favouring anyone."""
    return hashlib.sha256("|".join(map(str, parts)).encode()).hexdigest()


class Persuasion:
    def __init__(self, model: InfluenceModel, library: ArgumentLibrary) -> None:
        self.model = model
        self.library = library
        # Headlines this town has had, and the issues of the latest ones.
        self.landed: set[str] = set()
        self.in_the_news: set[str] = set()

    # ── Where someone stands ─────────────────────────────────────────────

    @property
    def undecided(self) -> str:
        return self.model.undecided_id

    def stance(self, agent: AgentState) -> str:
        return agent.current_opinion.candidate if agent.current_opinion else self.undecided

    def lean(self, agent: AgentState, argument: Argument) -> tuple[Readout, float, float]:
        """Their read-out; whether the argument is congenial (+1), contrary (-1)
        or neither (0, on the fence); and how far away the options it helps are."""
        r = self.model.readout(agent.beliefs)
        utilities = agent.beliefs.utilities
        helped = [u for o, u in utilities.items() if self.library.favours(argument, o)]
        gap = max(0.0, utilities[r.top] - max(helped)) if helped and r.top else 0.0
        if r.stance == self.undecided:
            return r, 0.0, gap
        return r, 1.0 if self.library.favours(argument, r.top) else -1.0, gap

    # ── What they know ───────────────────────────────────────────────────

    def know(self, agent: AgentState) -> dict[str, HeldArgument]:
        """The arguments a resident holds. The first time anyone asks, they are
        given what someone like them would already have heard."""
        if not agent.arguments and agent.beliefs is not None:
            self._first_knowledge(agent)
        return agent.arguments

    def _first_knowledge(self, agent: AgentState) -> None:
        held, weights = agent.arguments, agent.beliefs.weights
        r = self.model.readout(agent.beliefs)
        unsure = self.stance(agent) == self.undecided
        voice = agent.definition.tier == "voice"
        ranked = sorted(weights, key=lambda i: (-weights[i], lot(agent.agent_id, i)))
        leading = {i for i in ranked[:3] if weights[i] > 0}
        for argument in self.library.all.values():
            ours = argument.option == r.top or (unsure and argument.option == r.second)
            theirs = not unsure and self.library.favours(argument, r.top)
            if argument.id in agent.definition.says.arguments:
                # Something the persona says in their own words is their own.
                held[argument.id] = HeldArgument(
                    strength=C.KNOW_OWN * (C.KNOW_UNSURE if unsure else 1.0), own=True
                )
            elif argument.issue not in leading:
                # People know their side's whole case, less firmly off their own
                # subjects; the town's written voices know it best.
                if theirs:
                    known = C.KNOW_SIDE_VOICE if voice else C.KNOW_SIDE_NEIGHBOR
                    held[argument.id] = HeldArgument(strength=known, own=True)
            elif argument.sign > 0:
                strength = C.KNOW_OWN * (C.KNOW_UNSURE if unsure else 1.0)
                held[argument.id] = HeldArgument(
                    strength=strength if ours else C.KNOW_HEARSAY, own=ours
                )
            else:
                held[argument.id] = HeldArgument(
                    strength=C.KNOW_HEARSAY if ours else C.KNOW_RIVAL, own=theirs
                )
        if r.top and not any(h.own and self.library[k].sign > 0 for k, h in held.items()):
            mine = [a for a in self.library.all.values() if a.option == r.top and a.sign > 0]
            if mine:
                best = max(mine, key=lambda a: (a.quality, lot(agent.agent_id, a.key)))
                held[best.id] = HeldArgument(strength=C.KNOW_OWN, own=True)

    def sayable(self, agent: AgentState, argument: Argument) -> bool:
        if argument.after_news and argument.after_news not in self.landed:
            return False
        return not argument.only or agent.agent_id in argument.only

    def strength(self, agent: AgentState, argument: Argument, to: str | None = None) -> float:
        """What is left of an argument in someone's hands: less once it has been
        answered for them, half once they have used it on this person."""
        held = self.know(agent).get(argument.id)
        if held is None:
            return 0.0
        left = held.strength * (1.0 - held.answered) * argument.quality
        if to is not None and argument.id in ties.told(agent, to):
            left *= C.USED_BEFORE
        return left

    def usable(
        self,
        agent: AgentState,
        wanted: Callable[[Argument], bool],
        floor: float,
        to: str | None = None,
    ) -> list[Argument]:
        """The arguments someone could make now, best first."""
        r = self.model.readout(agent.beliefs)
        rows = []
        for argument_id in self.know(agent):
            argument = self.library.get(argument_id)
            if argument is None or not self.sayable(agent, argument) or not wanted(argument):
                continue
            left = self.strength(agent, argument, to)
            if left >= floor:
                cares = C.ISSUE_FLOOR + agent.beliefs.weights.get(argument.issue, 0.0)
                rows.append((round(left * cares, 9), argument))
        lots = {o: self.model.lot(agent.agent_id, o) for o in self.model.option_ids}
        rows.sort(
            key=lambda row: (
                -row[0],
                row[1].option != r.top,
                row[1].option != r.second,
                lot(agent.agent_id, row[1].key),
                lots[row[1].option],
            )
        )
        return [argument for _, argument in rows]

    # ── Finding something to say ─────────────────────────────────────────

    def counter(
        self,
        agent: AgentState,
        argument: Argument,
        to: str | None = None,
        skip: Iterable[str] = (),
    ) -> Argument | None:
        """Their best real answer to an argument, if they have one."""
        side, skip = self.stance(agent), set(skip)

        def answers(reply: Argument) -> bool:
            if reply.id == argument.id or reply.id in skip:
                return False
            if not self.library.meets(reply, argument):
                return False
            return side == self.undecided or self.library.favours(reply, side)

        return next(iter(self.usable(agent, answers, C.ANSWER_FLOOR, to)), None)

    def trade_off(
        self, agent: AgentState, argument: Argument, to: str | None = None
    ) -> Argument | None:
        """What weighs more with them, when they cannot answer the point itself."""
        side = self.stance(agent)
        if side == self.undecided:
            return None
        rows = self.usable(
            agent,
            lambda a: a.sign > 0 and a.option == side and a.issue != argument.issue,
            C.WEIGH_FLOOR,
            to,
        )
        return rows[0] if rows else None

    def another(
        self,
        agent: AgentState,
        argument: Argument,
        to: AgentState,
        floor: float,
        same_subject: bool = False,
    ) -> Argument | None:
        """A further argument to the same end, which this person has not had from
        them yet: on the same subject if they have one."""
        rows = self.usable(
            agent,
            lambda a: (
                a.id != argument.id
                and (a.option, a.sign) == (argument.option, argument.sign)
                and (a.subject == argument.subject or not same_subject)
            ),
            floor,
            to.agent_id,
        )
        fresh = [a for a in rows if a.id not in ties.told(agent, to.agent_id)]
        lately = ties.been_saying(agent)
        return min(
            fresh, key=lambda a: (a.subject != argument.subject, a.id in lately), default=None
        )

    def opening(
        self,
        agent: AgentState,
        other: AgentState,
        rng,
        *,
        issue: str | None = None,
        carried: Iterable[str] = (),
        plainly: bool = False,
    ) -> Argument | None:
        """What someone brings up with this person: their best reasons, bent
        toward what the other cares about and what is going round. ``plainly``
        is for someone who has been asked where they stand: a reason for it,
        not one against somebody else's. Asked about one ``issue``, they keep
        to it, for or against, if they have anything to say on it."""
        side, carried = self.stance(agent), set(carried)

        def theirs(a: Argument) -> bool:
            return side == self.undecided or self.library.favours(a, side)

        def mine(a: Argument) -> bool:
            return theirs(a) and (a.sign > 0 or not plainly or side == self.undecided)

        def asked_about(a: Argument) -> bool:
            return a.issue == issue and theirs(a)

        pool = (
            (self.usable(agent, asked_about, C.RAISE_FLOOR) if issue else [])
            or self.usable(agent, mine, C.RAISE_FLOOR)
            or self.usable(agent, lambda a: True, 0.02)
        )
        if not pool:
            return None
        used, saying = ties.told(agent, other.agent_id), ties.been_saying(agent)
        lately = ties.recent_issues(agent, other.agent_id)

        def pull(rank: int, a: Argument) -> float:
            v = 1.0 / (1.0 + C.RAISE_RANK * rank)
            v *= C.RAISE_CARES_FLOOR + other.beliefs.weights.get(a.issue, 0.0)
            v *= 1.0 if a.sign > 0 else C.RAISE_AGAINST
            v *= C.RAISE_AGAIN if a.id in used else 1.0
            v *= C.RAISE_SAME_STORY if a.id in saying else 1.0
            v *= C.RAISE_SAME_ISSUE if a.issue in lately else 1.0
            v *= C.RAISE_IN_THE_NEWS if a.issue in self.in_the_news else 1.0
            v *= C.RAISE_FROM_AWAY if a.id in carried else 1.0
            low, high = C.RAISE_SPREAD
            return v * (low + (high - low) * rng.random())

        return max(enumerate(pool), key=lambda row: pull(*row))[1]

    # ── Landing ──────────────────────────────────────────────────────────

    def trust(self, listener: AgentState, speaker: AgentState) -> float:
        side = self.stance(listener)
        value = (
            C.TRUST_BASE
            + C.TRUST_TIE * ties.tie(listener, speaker)
            + C.TRUST_SAME_TOWN * (listener.definition.town == speaker.definition.town)
            + C.TRUST_SAME_SIDE * (side == self.stance(speaker) != self.undecided)
            - C.TRUST_STRAIN * ties.strain(listener, speaker)
        )
        return max(C.TRUST_MIN, min(1.0, value))

    @staticmethod
    def _bias(side: float, confidence: float) -> float:
        """Congenial points go in a little easier, more so for the sure."""
        return 2.0 / (1.0 + math.exp(-C.BIAS_BETA * side * confidence / 50.0))

    def _openness(self, agent: AgentState) -> float:
        """How much gets in, for someone like them, where they are now."""
        open_to = agent.beliefs.traits.get("persuadability", C.AVERAGE_PERSUADABILITY)
        if self.stance(agent) == self.undecided:
            open_to = min(C.PERSUADABILITY_CAP, open_to + C.STILL_LOOKING)
        else:
            open_to *= 1.0 - C.SET_BY_HABIT * min(1.0, agent.beliefs.streak / C.HABIT_READOUTS)
        return open_to / C.AVERAGE_PERSUADABILITY

    def case(self, agent: AgentState, cell: Cell) -> float:
        """The whole case on one side of one issue, as this person holds it."""
        doubt = 1.0
        for argument_id in self.library.cells.get(cell, ()):
            held = agent.arguments.get(argument_id)
            if held:
                quality = self.library[argument_id].quality
                doubt *= 1.0 - quality * held.strength * (1.0 - held.answered)
        return 1.0 - doubt

    def _move(
        self, agent: AgentState, argument: Argument, before: float, entry: dict, source: str
    ) -> float:
        """Turn a change in the case into a push, and write down who did it."""
        change = self.case(agent, argument.cell) - before
        weight = C.ISSUE_FLOOR + agent.beliefs.weights.get(argument.issue, 0.0)
        delta = argument.sign * C.ARGUMENT_GAIN * weight * change
        if abs(delta) < 1e-9:
            return 0.0
        self.model.push(agent.beliefs, argument.option, delta, source=source)
        agent.beliefs.evidence += 1
        agent.beliefs.ledger.append(
            LedgerEntry(
                kind="conversation",
                agent_id=source,
                option=argument.option,
                delta=round(delta, 4),
                **entry,
            )
        )
        return delta

    def hear(
        self,
        listener: AgentState,
        speaker: AgentState,
        argument: Argument,
        *,
        role: str,
        ref: str,
        round_num: int,
        salience: dict[str, float],
        weight: float = 1.0,
    ) -> float:
        """One argument reaching one person. Returns how far it pushed them."""
        r, side, gap = self.lean(listener, argument)
        held = self.know(listener).setdefault(argument.id, HeldArgument(from_id=speaker.agent_id))
        held.last_round, held.times = round_num, held.times + 1
        if gap > C.EPS_GAP:
            return 0.0  # heard, not weighed
        others = ties.recent_stances(listener)
        backing = (
            sum(self.library.favours(argument, s) for s in others) / len(others) if others else 0.5
        )
        learn = (
            C.LEARN
            * self._openness(listener)
            * self.trust(listener, speaker)
            * (1.0 - gap / C.EPS_GAP)
            * self._bias(side, r.confidence)
            * (C.BACKING_FLOOR + C.BACKING_SPAN * backing)
            * C.ROLE_WEIGHT[role]
            * C.KIND_WEIGHT.get(argument.kind, 1.0)
            * (C.REINFORCE if side > 0 else 1.0)
            * (C.SALIENCE_FLOOR + C.SALIENCE_GAIN * salience.get(argument.issue, 0.0))
            * self.model.attention
            * weight
        )
        before = self.case(listener, argument.cell)
        held.strength += (1.0 - held.strength) * min(1.0, learn)
        entry = {
            "round": round_num,
            "ref": ref,
            "note": f"{speaker.definition.name}: {argument.short}",
            "argument_id": argument.id,
            "how": "overheard" if role == "listener" else "told",
        }
        return self._move(listener, argument, before, entry, speaker.agent_id)

    def answer(
        self,
        listener: AgentState,
        speaker: AgentState,
        reply: Argument,
        argument: Argument,
        *,
        ref: str,
        round_num: int,
        weight: float = 1.0,
    ) -> float:
        """An answer taking the wind out of an argument, for one person."""
        held = self.know(listener).get(argument.id)
        if held is None or held.strength <= 0.02:
            return 0.0
        r, side, _ = self.lean(listener, argument)
        before = self.case(listener, argument.cell)
        taken = (
            C.ANSWER
            * self.trust(listener, speaker)
            * reply.quality
            * self._bias(-side, r.confidence)
            * self._openness(listener)
            * weight
        )
        held.answered += (1.0 - held.answered) * min(0.9, taken)
        entry = {
            "round": round_num,
            "ref": ref,
            "note": f"{speaker.definition.name}: {reply.short}",
            "argument_id": reply.id,
            "how": "answered",
        }
        return self._move(listener, argument, before, entry, speaker.agent_id)

    def settle_in(self, agent: AgentState, thread, asker_name: str, round_num: int) -> float:
        """Nobody had an answer, so the point sinks in by itself."""
        argument = self.library.get(thread.argument_id)
        if argument is None:
            return 0.0
        held = self.know(agent).setdefault(argument.id, HeldArgument(from_id=thread.other))
        _, _, gap = self.lean(agent, argument)
        near = 1.0 - min(1.0, gap / C.EPS_GAP)
        before = self.case(agent, argument.cell)
        sinks = C.UNANSWERED_SETTLES * near * self._openness(agent)
        held.strength += (1.0 - held.strength) * min(1.0, sinks)
        held.answered *= 0.5
        entry = {
            "round": round_num,
            "ref": thread.ref,
            "note": f"never found an answer to {asker_name}: {argument.short}",
            "argument_id": argument.id,
            "how": "no_answer",
        }
        return self._move(agent, argument, before, entry, thread.other)

    def soften(self, agent: AgentState, argument: Argument, by: float) -> None:
        """Something in the news speaks to this argument; no push of its own
        (the headline has already made one)."""
        held = agent.arguments.get(argument.id)
        if held:
            held.answered += (1.0 - held.answered) * by

    @staticmethod
    def rehearse(agent: AgentState, argument_id: str) -> None:
        held = agent.arguments.get(argument_id)
        if held:
            held.strength += (1.0 - held.strength) * C.SAYING_IT

    @staticmethod
    def fade(agent: AgentState) -> None:
        """A beat goes by: what was only heard fades, and so do answers."""
        for held in agent.arguments.values():
            if not held.own:
                held.strength *= 1.0 - C.FADE
            held.answered *= 1.0 - C.FADE / 2
