"""
One line about a conversation: why it happened, and how it went.

Past tense, third person, one idea, at most 84 characters, and only what the
record contains: who came looking, whether these two had talked before, who
cut in, who walked off. No pronouns for anyone: nobody's is guessed.
"""

from __future__ import annotations

import random
import re
from collections import Counter

from backend.core.names import known_as
from backend.core.places import place_phrase
from backend.core.types import AgentState

from . import constants as C
from . import ties
from .encounters import Encounter
from .exchange import Exchange

LIMIT = 84
#: Two people who have talked this often have done it before, and it shows.
_OFTEN = 3

# ── Why ──────────────────────────────────────────────────────────────────

#: By what one of them calls the other in their own file.
_BY_TIE = {
    "friend": (
        "{a} stopped for {b}, a friend.",
        "{a} and {b} were friends, and stopped to talk.",
        "{a} had a minute for {b}, a friend.",
    ),
    "old friend": ("{a} stopped for {b}, an old friend.", "{a} and {b} went back a long way."),
    "neighbor": (
        "{a} and {b} lived a few doors apart.",
        "{a} stopped to talk to {b}, a neighbor.",
        "{a} and {b} were neighbors, and got talking.",
    ),
    "colleague": ("{a} and {b} knew each other from work.", "{a} and {b} had worked together."),
    "customer": (
        "{a} and {b} had done business before.",
        "{a} and {b} knew each other across a counter.",
    ),
    "mentor": ("{a} and {b} knew each other well.", "{a} stopped to see how {b} was."),
    # {x} wrote it down, about {y}.
    "elder": ("{y} was someone {x} listened to.", "{x} always had time for {y}."),
    "sparring partner": (
        "{a} and {b} never missed a chance to argue.",
        "{a} and {b} enjoyed an argument, and each other.",
    ),
    "family": ("{a} and {b} were as good as family.",),
}
_KNOWN = (
    "{a} and {b} knew each other.",
    "{a} stopped to talk to {b}.",
    "{a} had a minute, and so did {b}.",
    "{a} and {b} usually stopped to talk.",
    "{a} saw {b} {place}, and stopped.",
)
_BY_CHANCE = (
    "{a} and {b} were both {place}.",
    "{a} ran into {b} {place}.",
    "{a} and {b} got talking {place}.",
)
_FIRST_TIME = ("{a} and {b} talked for the first time {place}.", *_BY_CHANCE)
_ONCE_MORE = (
    "{a} and {b} were both {place}.",
    "{a} ran into {b} again {place}.",
    "{a} and {b} got talking again {place}.",
    "{a} and {b} got talking {place}, and {c} stopped to listen.",
)
_AS_USUAL = (*_ONCE_MORE, "{a} and {b} found each other again {place}.")
_SORE = (
    "There was still something between {a} and {b}.",
    "{a} and {b} were still sore at each other.",
)
_CHANGED = (
    "Word was that {b} had changed their mind.",
    "There was talk about {b}. {a} went and asked.",
    "{a} had heard about {b}, and wanted to know why.",
    "{a} had to hear it from {b}.",
)
_CURIOUS = (
    "{a} wanted to hear what {b} thought.",
    "{a} went to find out where {b} stood.",
    "{a} wondered what {b} made of it all.",
    "{a} was curious about {b}.",
)
_FROM_AWAY = (
    "{a} and {b} did not often cross paths.",
    "{a} and {b} lived in different towns, and got talking.",
)
_BY_REASON = {
    "answer": (
        "{a} owed {b} an answer.",
        "{a} had not forgotten what {b} said.",
        "{a} came back to something {b} had said.",
        "{a} had been thinking, and went to find {b}.",
    ),
    "came_round": (
        "{a} had something to own up to.",
        "{a} had something to tell {b}.",
        "{a} had come around, and went to find {b}.",
    ),
    "help": (
        "{a} was still thinking about a talk with {other}.",
        "{a} and {other} had left something open. {a} asked {b}.",
        "{a} asked {b} for help with an argument.",
        "{a} could not shake a talk with {other}.",
    ),
    "repair": (
        "{a} walked over to {b}.",
        "{a} went to find {b}.",
        "There had been words. {a} walked over to {b}.",
    ),
    "visit": (
        "{a} came over from {home} to see {b}.",
        "{a} was over from {home}, and looked for {b}.",
    ),
    "errand": (
        "{a} came looking for {b}.",
        "{a} had a question for {b}.",
        "{a} had been meaning to ask {b} something.",
        "{a} went to see {b}.",
    ),
}

# ── How it went ──────────────────────────────────────────────────────────

#: By the last thing that decided it. {x} did it, {y} is who it was done to.
_HOW = {
    "no_answer": (
        "{x} had no answer, and said so.",
        "{x} did not have an answer for that one.",
        "{x} had to think about that one.",
        "{y} had {x} there.",
    ),
    "grant": (
        "{x} went away thinking.",
        "{x} wanted to think about it.",
        "{x} had not looked at it that way.",
        "{x} took that one home.",
        "{y} gave {x} something to think about.",
    ),
    "answer": (
        "{a} and {b} went back and forth, and neither gave way.",
        "{a} and {b} each had an answer for the other.",
        "{a} and {b} did not settle it.",
        "Neither {a} nor {b} gave way.",
    ),
    "counter": (
        "{x} had an answer ready.",
        "{x} did not see it that way.",
        "{x} saw it another way, and said so.",
        "{a} and {b} did not agree, and left it there.",
    ),
    "weigh": (
        "{x} granted the point and stayed put.",
        "{x} agreed, up to a point.",
        "{x} could see it, and cared more about something else.",
    ),
    "agree": (
        "{a} and {b} saw it the same way.",
        "{y} found {x} already on that side.",
        "{a} and {b} had nothing to argue about.",
        "{a} and {b} agreed, and left it at that.",
        "{x} did not need convincing.",
        "Neither {a} nor {b} needed convincing.",
    ),
    "drifted": (
        "{a} and {b} agreed, and got on to other things.",
        "{a} and {b} agreed, and talked about something else.",
        "It was quickly settled, and {a} and {b} talked about other things.",
    ),
    "add": (
        "{x} agreed, and had one more reason.",
        "{x} agreed, and added something.",
        "{a} and {b} saw it the same way.",
        "{a} and {b} had nothing to argue about.",
    ),
    "all_agree": ("{a}, {b} and {c} saw it the same way.", "Nobody there needed convincing."),
    "listened": ("{a} and {b} agreed. {c} listened.", "{a} and {b} agreed, with {c} standing by."),
    "dissent": (
        "{a} and {b} agreed. {x} did not.",
        "{a} and {b} were of one mind. {x} was not.",
        "{x} could not go along with {a} and {b}.",
        "{x} did not see it the way {a} and {b} did.",
    ),
    "quarrel": (
        "{a} and {b} had words, and {x} walked off.",
        "{a} and {b} fell out, and {x} left.",
        "{x} walked off in the middle of it.",
    ),
    "repair": ("{a} and {b} made up.", "{a} said sorry, and that was that."),
    "own_up": (
        "{a} came back to say {b} had been right.",
        "{b} had been right, and {a} said so.",
        "{a} gave {b} the credit.",
    ),
    "homework": (
        "{b} had an answer for {a}.",
        "{b} gave {a} something to say.",
        "{a} had not thought of that. {b} had.",
    ),
    "nothing": ("{a} and {b} talked about other things.", "{a} and {b} passed the time."),
}
#: What decides it, the first of these that was done.
_IN_ORDER = ("own_up", "no_answer", "grant", "answer", "counter", "weigh", "add", "agree")

#: Somebody came back with an answer, and then: by what came of it.
_BACK = {
    "no_answer": ("{a} had an answer this time. {b} did not.",),
    "grant": (
        "{a} had an answer this time, and {b} took it in.",
        "{a} had an answer for {b} this time.",
    ),
    "unsure": ("{a} came with an answer and left with a question.",),
    "agree": ("{a} had the answer, and {b} agreed.", "{a} had an answer for {b} this time."),
    "hold": (
        "{a} had an answer this time. It did not settle it.",
        "{a} came back to {b} with an answer.",
    ),
}


#: A model failed somebody in the middle of it, or before a word was said.
_BROKE_OFF = (
    "{a} and {b} did not get to finish.",
    "{a} and {b} had to leave it there.",
)
_NEVER_BEGAN = ("{a} and {b} did not get to talk after all.",)


def _line(lines: tuple[str, ...], rng: random.Random, **slots: str | None) -> str:
    """One of these that fits, or as much of the first as does. A slot with
    nothing to put in it rules its line out."""
    told = [x.format(**slots) for x in lines if all(slots[s] for s in re.findall(r"{(\w+)}", x))]
    short = [line for line in told if len(line) <= LIMIT]
    if short:
        return rng.choice(short)
    return told[0][: LIMIT - 1].rsplit(" ", 1)[0].rstrip(",.;") + "…"


def _named(people: list[AgentState]) -> dict[str, str]:
    """First names, unless two people here share one."""
    short = {p.agent_id: known_as(p.definition.name) for p in people}
    often = Counter(short.values())
    return {
        p.agent_id: p.definition.name if often[short[p.agent_id]] > 1 else short[p.agent_id]
        for p in people
    }


def why(meeting: Encounter, round_num: int, other: str, home: str, rng: random.Random) -> str:
    """What brought these people together. ``other`` is the absent party of the
    unfinished business, ``home`` the opener's own town, both as spoken."""
    one, two, *rest = meeting.members
    names, thread = _named(meeting.members), meeting.thread
    a, b = names[one.agent_id], names[two.agent_id]
    x, y = a, b
    written = ties.declared(one, two)
    if meeting.why == "answer" and thread and thread.status == "came_round":
        lines = _BY_REASON["came_round"]
    elif meeting.why == "tie" and written:
        lines = _BY_TIE.get(str(written.get("type", "")).lower(), _KNOWN)
        if written not in one.definition.relationships:
            x, y = b, a
    elif meeting.why == "curious":
        lines = _curious(one, two, round_num)
    else:
        lines = _BY_REASON.get(meeting.why) or _chance(one, two)
    c = names[rest[0].agent_id] if len(rest) == 1 else None
    place = place_phrase(meeting.place)
    return _line(lines, rng, a=a, b=b, c=c, x=x, y=y, other=other, home=home, place=place)


def _curious(one: AgentState, two: AgentState, round_num: int) -> tuple[str, ...]:
    if one.definition.town != two.definition.town:
        return _FROM_AWAY
    changed = ties.changed_mind_round(two)
    if changed is not None and round_num - changed <= C.CURIOUS_BEATS:
        return _CHANGED
    return _CURIOUS


def _chance(one: AgentState, two: AgentState) -> tuple[str, ...]:
    """Nothing brought them there but the hour: what there was between them."""
    if ties.strain(one, two) > 0:
        return _SORE
    known = one.contacts.get(two.agent_id)
    times = known.times if known else 0
    if not times:
        return _FIRST_TIME if ties.declared(one, two) is None else _BY_CHANCE
    return _AS_USUAL if times >= _OFTEN else _ONCE_MORE


def outcome(meeting: Encounter, exchange: Exchange, rng: random.Random) -> str:
    """How it went, from the moves alone."""
    one, two, *rest = meeting.members
    names = _named(meeting.members)
    how, by, to = _decided(meeting, exchange)
    if how == "agree" and len(rest) == 1:
        cut_in = any(t.move == "chime_in" for t in exchange.turns)
        how = "all_agree" if cut_in else rng.choice(("listened", how))
    lines = _HOW[how]
    if meeting.kind == "return" and how not in ("quarrel", "own_up"):
        lines = _BACK[_led_to(how, by == one.agent_id)]
    return _line(
        lines,
        rng,
        a=names[one.agent_id],
        b=names[two.agent_id],
        c=names[rest[0].agent_id] if len(rest) == 1 else None,
        x=names.get(by or ""),
        y=names.get(to or ""),
    )


def broke_off(meeting: Encounter, began: bool, rng: random.Random) -> str:
    """The same for a talk that was cut short, which decided nothing."""
    names = _named(meeting.members)
    a, b = (names[p.agent_id] for p in meeting.members[:2])
    return _line(_BROKE_OFF if began else _NEVER_BEGAN, rng, a=a, b=b)


def _decided(meeting: Encounter, exchange: Exchange) -> tuple[str, str | None, str | None]:
    """The thing that decided how a talk went, who did it, and to whom."""
    moves = {t.move: t for t in exchange.turns}
    if meeting.kind in ("repair", "homework"):
        return meeting.kind, None, None
    if exchange.quarrel:
        how, move = "quarrel", "walk_off"
    elif exchange.dissenter:
        return "dissent", exchange.dissenter, None
    else:
        how = move = next((m for m in _IN_ORDER if m in moves), "nothing")
        if how == "agree" and "small_talk" in moves:
            how = "drifted"
    turn = moves.get(move)
    return how, turn.by if turn else None, turn.to if turn else None


def _led_to(how: str, by_them: bool) -> str:
    """What came of an answer somebody brought back. ``by_them``: it was the one
    who brought it that did this."""
    if how in ("no_answer", "grant"):
        return "unsure" if how == "grant" and by_them else how
    return "agree" if how in ("add", "agree", "all_agree", "listened", "drifted") else "hold"
