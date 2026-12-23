"""
What there is between two residents: how well they know each other, when they
last spoke and about what, and any strain left over from a quarrel.

Small functions over ``AgentState``; everything they read or write is on the
state itself, so it travels with a checkpoint.
"""

from __future__ import annotations

from backend.core.types import AgentState, Contact

from . import constants as C

_ISSUES_KEPT = 3
_TOLD_KEPT = 24


def declared(a: AgentState, b: AgentState) -> dict | None:
    """The authored relationship between two residents, from either side."""
    for src, dst in ((a, b), (b, a)):
        names = {dst.agent_id.lower(), dst.definition.name.lower()}
        for rel in src.definition.relationships:
            if str(rel.get("agent", "")).strip().lower() in names:
                return rel
    return None


def tie(a: AgentState, b: AgentState) -> float:
    """How close two residents are (0 = strangers): the strongest of what their
    personas say, from either side, and what has grown between them since."""
    best = max(a.relationships_dyn.get(b.agent_id, 0.0), b.relationships_dyn.get(a.agent_id, 0.0))
    for src, dst in ((a, b), (b, a)):
        names = {dst.agent_id.lower(), dst.definition.name.lower()}
        for rel in src.definition.relationships:
            if str(rel.get("agent", "")).strip().lower() in names:
                best = max(best, float(rel.get("strength", 0.5)))
    return best


def strain(a: AgentState, b: AgentState) -> float:
    return max(
        a.contacts[b.agent_id].strain if b.agent_id in a.contacts else 0.0,
        b.contacts[a.agent_id].strain if a.agent_id in b.contacts else 0.0,
    )


def grow(a: AgentState, b: AgentState, rate: float) -> None:
    for x, y in ((a, b), (b, a)):
        now = x.relationships_dyn.get(y.agent_id, 0.0)
        x.relationships_dyn[y.agent_id] = round(min(1.0, now + rate * (1.0 - now)), 4)


def meet(
    a: AgentState, b: AgentState, round_num: int, issue: str | None, stances: dict[str, str]
) -> None:
    """Both remember that they spoke, about what, and where the other stood."""
    for x, y in ((a, b), (b, a)):
        known = x.contacts.get(y.agent_id)
        if known is None:
            known = x.contacts[y.agent_id] = Contact(last_round=round_num, times=0)
        known.last_round = round_num
        known.times += 1
        known.stance = stances.get(y.agent_id, "")
        if issue:
            known.issues = [*known.issues, issue][-_ISSUES_KEPT:]


def tell(speaker: AgentState, listener_id: str, argument_id: str, round_num: int) -> None:
    """The speaker has now used this argument on them."""
    known = speaker.contacts.get(listener_id)
    if known is None:
        known = speaker.contacts[listener_id] = Contact(last_round=round_num, times=0)
    if argument_id not in known.told:
        known.told = [*known.told, argument_id][-_TOLD_KEPT:]


def told(speaker: AgentState, listener_id: str) -> list[str]:
    known = speaker.contacts.get(listener_id)
    return known.told if known else []


def been_saying(speaker: AgentState, talks: int = C.STORY_KEEPS_TALKS) -> set[str]:
    """The arguments someone has made to anybody at all in their last few talks."""
    return {
        turn["argument"]
        for record in speaker.conversations[-talks:]
        for turn in record.turns
        if turn.get("by") == speaker.agent_id and turn.get("argument")
    }


def recent_issues(a: AgentState, other_id: str) -> list[str]:
    known = a.contacts.get(other_id)
    return known.issues if known else []


def recent_stances(a: AgentState, count: int = C.BACKING_PARTNERS) -> list[str]:
    """Where the last few people they spoke with stood, latest first."""
    known = [i for i in a.contacts if a.contacts[i].times > 0]
    known.sort(key=lambda i: (-a.contacts[i].last_round, -a.contacts[i].times, i))
    return [a.contacts[i].stance for i in known[:count]]


def add_strain(a: AgentState, b: AgentState, amount: float, round_num: int) -> None:
    for x, y in ((a, b), (b, a)):
        known = x.contacts.get(y.agent_id)
        if known is None:
            known = x.contacts[y.agent_id] = Contact(last_round=round_num, times=0)
        known.strain = min(1.0, known.strain + amount)


def set_strain(a: AgentState, b: AgentState, value: float) -> None:
    for x, y in ((a, b), (b, a)):
        if y.agent_id in x.contacts:
            x.contacts[y.agent_id].strain = value


def ease_strain(a: AgentState) -> None:
    for known in a.contacts.values():
        if known.strain:
            known.strain = round(max(0.0, known.strain - C.STRAIN_EASES), 4)


def changed_mind_round(a: AgentState) -> int | None:
    """The round of their latest change of mind, if there has been one."""
    for before, after in zip(reversed(a.opinions[:-1]), reversed(a.opinions[1:]), strict=True):
        if before.candidate != after.candidate:
            return after.round_number
    return None
