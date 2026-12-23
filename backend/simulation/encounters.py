"""
Who meets whom this beat.

Meetings come from where people already are. Somebody with a reason to speak
turns to somebody nearby, drawn by how well they know each other, by
unfinished business, by curiosity, and pushed away by having just talked or
by a quarrel; one or two of the people already standing there may join. The
strongest reason is kept, because it is also the caption: "Nell owed Marcus
an answer".

Everything here is a pure function of the residents, the round and the seed.
Input order never matters, and nothing looks at which option is which.
"""

from __future__ import annotations

import math
import random
from dataclasses import dataclass, field

from backend.core.types import AgentState, CivicAgentState, Thread

from . import constants as C
from . import threads, ties
from .persuasion import Persuasion, lot
from .whereabouts import distance


@dataclass
class Encounter:
    """A conversation about to happen: whoever opens it, whoever is spoken to,
    then anyone listening."""

    members: list[AgentState]
    place: str
    kind: str = "talk"  # talk | homework | return | repair
    why: str = "place"  # place | tie | curious | visit | errand | answer | help | repair
    thread: Thread | None = None
    stops: dict[str, str] = field(default_factory=dict)


class Town:
    """One town's people at one beat, ready to be paired off."""

    def __init__(
        self,
        mind: Persuasion,
        town_id: str,
        town: dict,
        round_num: int,
        people: list[AgentState],
    ) -> None:
        self.mind = mind
        self.id = town_id
        self.town = town
        self.round = round_num
        live = [a for a in people if a.state != CivicAgentState.ERROR and a.beliefs is not None]
        self.people = sorted(live, key=lambda a: a.agent_id)
        self.stop = {a.agent_id: a.current_location for a in self.people}
        self.free = {a.agent_id: a for a in self.people}

    def _rng(self, *parts: str) -> random.Random:
        scenario_id = self.mind.model.scenario.id
        return random.Random("|".join([scenario_id, self.id, str(self.round), *parts]))

    # ── Forming ──────────────────────────────────────────────────────────

    def encounters(self) -> list[Encounter]:
        out = self._making_up()
        for opener in self._openers():
            if opener.agent_id not in self.free or len(self.free) < 2:
                continue
            meeting = self._approach(opener)
            self._joiners(meeting)
            out.append(meeting)
        for meeting in out:
            meeting.stops = {a.agent_id: self.stop[a.agent_id] for a in meeting.members}
        return out

    def _take(self, *people: AgentState) -> list[AgentState]:
        for a in people:
            self.free.pop(a.agent_id, None)
        return list(people)

    def _making_up(self) -> list[Encounter]:
        """After a few beats, one of two people who quarrelled walks over."""
        rng, out = self._rng("mend"), []
        for a in sorted(self.people, key=lambda a: lot(self.round, a.agent_id, "mend")):
            row = threads.quarrel(a)
            if row is None or self.round - row.opened_round < C.REPAIR_AFTER_BEATS:
                continue
            other = self.free.get(row.other)
            if a.agent_id not in self.free or other is None:
                continue
            if rng.random() < C.REPAIR_BASE + C.REPAIR_TIE * ties.tie(a, other):
                members = self._take(a, other)
                out.append(Encounter(members, self.stop[other.agent_id], "repair", "repair", row))
        return out

    def _openers(self) -> list[AgentState]:
        """Who has a reason to speak. Anyone who came to town for someone, then
        anyone with unfinished business, then whoever feels like it."""
        rng, rows = self._rng("open"), []
        for a in sorted(self.people, key=lambda a: lot(self.round, a.agent_id)):
            errand = self._errand(a)
            visiting = errand is not None and a.definition.town != self.id
            business = errand or threads.open_question(a) or threads.owes_anyone(a)
            chance = C.OPEN_VOICE if a.definition.tier == "voice" else C.OPEN_NEIGHBOR
            chance += C.OPEN_UNFINISHED if business else 0.0
            roll = rng.random()
            if visiting or roll < chance:
                rows.append((0 if visiting else 1 if business else 2, roll, a.agent_id, a))
        rows.sort(key=lambda row: row[:3])
        return [row[3] for row in rows]

    def _errand(self, a: AgentState) -> Thread | None:
        """What they set out to do today, if the person it is about is free."""
        due = threads.live_errands(a, self.round)
        return next((t for t in due if t.other in self.free), None)

    def _approach(self, a: AgentState) -> Encounter:
        rng, errand = self._rng("meet", a.agent_id), self._errand(a)
        if errand is not None and a.definition.town != self.id:
            # Nobody crosses a river to see a friend and stops at the diner.
            b = self.free[errand.other]
            return Encounter(self._take(a, b), self.stop[b.agent_id], *self._reason(a, b))
        others = [b for b in self.free.values() if b is not a]
        met = sum(1 for known in a.contacts.values() if known.times)
        busy = errand is not None or threads.open_question(a) is not None
        if rng.random() < C.NEW_FACES / (met + C.NEW_FACES) and not busy:
            strangers = [
                b
                for b in others
                if b.agent_id not in a.contacts and self.stop[b.agent_id] == self.stop[a.agent_id]
            ]
            others = strangers or others
        rows = []
        for b in sorted(others, key=lambda b: lot(self.round, a.agent_id, b.agent_id)):
            parts = self.pulls(a, b)
            noise = -math.log(-math.log(min(1 - 1e-12, max(1e-12, rng.random()))))
            rows.append((sum(parts.values()) + C.CHOICE_NOISE * noise, b, parts))
        _, b, parts = max(rows, key=lambda row: row[0])
        typical = {k: sum(row[2][k] for row in rows) / len(rows) for k in parts}
        stands_out = max(("place", "tie", "curious"), key=lambda k: parts[k] - typical[k])
        return Encounter(self._take(a, b), self.stop[b.agent_id], *self._reason(a, b, stands_out))

    def _joiners(self, meeting: Encounter) -> None:
        """People already at that spot drift in: usually nobody, never a crowd."""
        a, b = meeting.members[:2]
        rng = self._rng("join", a.agent_id)
        for chance in (C.THIRD_JOINS, C.FOURTH_JOINS):
            near = [c for c in self.free.values() if self.stop[c.agent_id] == meeting.place]
            if not near or rng.random() >= chance:
                return
            rows = []
            for c in sorted(near, key=lambda c: lot(self.round, a.agent_id, c.agent_id, "join")):
                pull = (sum(self.pulls(c, a).values()) + sum(self.pulls(c, b).values())) / 2
                noise = -math.log(-math.log(min(1 - 1e-12, max(1e-12, rng.random()))))
                rows.append((pull + C.CHOICE_NOISE * noise, c))
            meeting.members.extend(self._take(max(rows, key=lambda row: row[0])[1]))

    # ── What draws one person to another ─────────────────────────────────

    def pulls(self, a: AgentState, b: AgentState) -> dict[str, float]:
        return {
            "tie": C.W_TIE * ties.tie(a, b),
            "place": C.W_PLACE * self._near(a, b),
            "unfinished": C.W_UNFINISHED * self._unfinished(a, b),
            "curious": C.W_CURIOUS * self._curious(a, b),
            "side": C.W_SAME_SIDE * self._same_side(a, b),
            "issue": C.W_SHARED_ISSUE * self._shared_issues(a, b),
            "recent": -C.W_JUST_TALKED * self._just_talked(a, b),
            "strain": -C.W_STRAIN * ties.strain(a, b),
        }

    def _near(self, a: AgentState, b: AgentState) -> float:
        here, there = self.stop[a.agent_id], self.stop[b.agent_id]
        if here == there:
            return 1.0
        return C.REACH_GAIN * math.exp(-distance(self.town, here, there) / C.REACH_PIXELS)

    def _unfinished(self, a: AgentState, b: AgentState) -> float:
        if threads.owed(a, b.agent_id):
            return C.PULL_ANSWER
        if threads.help_from(self.mind, a, b):
            return C.PULL_HELP
        if threads.errand_to(a, self.round, b.agent_id):
            return C.PULL_ERRAND
        between = ((a, b.agent_id), (b, a.agent_id))
        for owner, other in between:
            question = threads.open_question(owner)
            if question and question.other == other:
                return C.PULL_OPEN
        return 0.0

    def _curious(self, a: AgentState, b: AgentState) -> float:
        mine, theirs = self.mind.stance(a), self.mind.stance(b)
        fence = self.mind.undecided
        changed = ties.changed_mind_round(b)
        value = 0.0
        if changed is not None and self.round - changed <= C.CURIOUS_BEATS:
            value = C.CURIOUS_CHANGED
        if a.definition.town != b.definition.town:
            value = max(value, C.CURIOUS_VISITOR)
        if mine == fence != theirs:
            value = max(value, C.CURIOUS_UNDECIDED)
        elif mine != theirs and fence not in (mine, theirs):
            value = max(value, C.CURIOUS_OTHER_SIDE)
        return value

    def _same_side(self, a: AgentState, b: AgentState) -> float:
        return float(self.mind.stance(a) == self.mind.stance(b) != self.mind.undecided)

    @staticmethod
    def _shared_issues(a: AgentState, b: AgentState) -> float:
        mine, theirs = a.beliefs.weights, b.beliefs.weights
        return min(1.0, 2.0 * sum(min(mine[i], theirs.get(i, 0.0)) for i in mine))

    def _just_talked(self, a: AgentState, b: AgentState) -> float:
        known = a.contacts.get(b.agent_id)
        if known is None or not known.times:
            return 0.0
        return math.exp(-(self.round - known.last_round) / C.JUST_TALKED_BEATS)

    def _reason(
        self, a: AgentState, b: AgentState, otherwise: str = "tie"
    ) -> tuple[str, str, Thread | None]:
        """What kind of talk this is, why it is happening, and the unfinished
        business it is about: that first, then whatever stood out most."""
        owed = threads.owed(a, b.agent_id)
        if owed:
            return "return", "answer", owed
        helped = threads.help_from(self.mind, a, b)
        if helped:
            return "homework", "help", helped
        errand = threads.errand_to(a, self.round, b.agent_id)
        if errand:
            return "talk", "visit" if errand.ref.startswith("pair:") else "errand", errand
        return "talk", otherwise, None
