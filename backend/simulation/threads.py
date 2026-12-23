"""
Unfinished business: the thing that makes tomorrow's meeting follow from
today's.

Three kinds, one record (``Thread`` on the resident who carries it):

* **unanswered** - somebody made a point they could not answer. They may ask
  a friend, overhear the answer, or read it in the paper, and then go back to
  the person who asked. If nobody helps, the point settles in.
* **errand** - a persona goal that names somebody ("Ask Gordon plainly what
  paying down the debt saves"), live during its own stretch of the run; or a
  visit to an old friend in the next town.
* **quarrel** - two people who went at it. They avoid each other until one of
  them walks over.
"""

from __future__ import annotations

import re

from backend.core.names import also_called
from backend.core.types import AgentDefinition, AgentState, Thread

from . import constants as C
from .arguments import Argument
from .persuasion import Persuasion

# ── Looking things up ──────────────────────────────────────────────────────


def open_question(agent: AgentState) -> Thread | None:
    """The point they are still chewing on, if there is one."""
    return next((t for t in agent.threads if t.kind == "unanswered" and t.status == "open"), None)


def owed(agent: AgentState, other_id: str) -> Thread | None:
    """Something they mean to go back to ``other_id`` with: an answer they have
    found since, or word that the other one was right."""
    return next(
        (
            t
            for t in agent.threads
            if t.kind == "unanswered"
            and t.other == other_id
            and t.status in ("answered", "came_round")
        ),
        None,
    )


def owes_anyone(agent: AgentState) -> Thread | None:
    return next((t for t in agent.threads if t.status in ("answered", "came_round")), None)


def live_errands(agent: AgentState, round_num: int) -> list[Thread]:
    return [
        t
        for t in agent.threads
        if t.kind == "errand" and t.status == "open" and t.opened_round <= round_num <= t.due_round
    ]


def errand_to(agent: AgentState, round_num: int, other_id: str) -> Thread | None:
    return next((t for t in live_errands(agent, round_num) if t.other == other_id), None)


def quarrel(agent: AgentState) -> Thread | None:
    return next((t for t in agent.threads if t.kind == "quarrel" and t.status == "open"), None)


def help_from(mind: Persuasion, agent: AgentState, friend: AgentState) -> Thread | None:
    """The open question this friend could answer. People take an answer from
    their own side; someone still undecided will take one from anybody."""
    side = mind.stance(agent)
    if side != mind.undecided and mind.stance(friend) != side:
        return None
    question = open_question(agent)
    if question is None or question.other == friend.agent_id:
        return None
    argument = mind.library.get(question.argument_id)
    if argument is None:
        return None
    already = agent.contacts[question.other].told if question.other in agent.contacts else []
    return question if mind.counter(friend, argument, skip=already) else None


# ── Opening and closing questions ──────────────────────────────────────────


def cares(mind: Persuasion, agent: AgentState, argument: Argument) -> bool:
    """Would this point stay with them? Only one at a time, only on something
    that matters to them, and only from close enough to be worth weighing."""
    if (
        sum(t.kind == "unanswered" and t.status == "open" for t in agent.threads)
        >= C.OPEN_QUESTIONS
    ):
        return False
    if agent.beliefs.weights.get(argument.issue, 0.0) < C.QUESTION_WEIGHT:
        return False
    return mind.lean(agent, argument)[2] < C.EPS_GAP


def found(thread: Thread, reply_id: str, helper_id: str | None, round_num: int) -> None:
    thread.status, thread.reply_id, thread.helper_id = "answered", reply_id, helper_id
    thread.due_round = round_num + C.ANSWER_KEEPS_BEATS


def overhear(
    mind: Persuasion,
    listener: AgentState,
    speaker: AgentState,
    argument: Argument,
    round_num: int,
) -> Thread | None:
    """Someone says, to anyone, the very thing this person was missing."""
    question = open_question(listener)
    if question is None or question.opened_round >= round_num:
        return None
    asked = mind.library.get(question.argument_id)
    if asked is None or not mind.library.meets(argument, asked):
        return None
    if argument.id in (listener.contacts.get(question.other) or _NOBODY).told:
        return None
    side = mind.stance(listener)
    if side != mind.undecided and not mind.library.favours(argument, side):
        return None
    if not mind.sayable(listener, argument):
        return None
    found(question, argument.id, speaker.agent_id, round_num)
    return question


class _Nobody:
    told: list[str] = []


_NOBODY = _Nobody()


def read_in_the_news(mind: Persuasion, agent: AgentState, item, ref: str, round_num: int) -> None:
    """A headline can be the answer someone was looking for."""
    question = open_question(agent)
    asked = mind.library.get(question.argument_id) if question else None
    if asked is None:
        return
    speaks = any(
        e.issue == asked.issue and (e.delta < 0) == ((e.option == asked.option) == (asked.sign > 0))
        for e in getattr(item, "effects", []) or []
    )
    if not speaks:
        return
    mind.soften(agent, asked, C.NEWS_ANSWERS)
    side = mind.stance(agent)
    replies = [
        a
        for a in mind.library.answers_to(asked)
        if mind.sayable(agent, a) and (side == mind.undecided or mind.library.favours(a, side))
    ]
    # Whichever of them it was falls to this person by lot, not by the list.
    reply = min(
        replies, key=lambda a: (mind.model.lot(agent.agent_id, a.option), a.key), default=None
    )
    question.helper_id = ref
    if reply is None:
        question.status = "settled"
    else:
        found(question, reply.id, ref, round_num)


def after_a_change(mind: Persuasion, agent: AgentState, round_num: int) -> None:
    """They changed their mind, so what they meant to say has changed too: an
    argument they had no answer to may now be one they would make themselves."""
    side = mind.stance(agent)
    for t in agent.threads:
        if t.kind != "unanswered" or t.status not in ("open", "answered"):
            continue
        argument = mind.library.get(t.argument_id)
        if argument is None or side == mind.undecided:
            continue
        if mind.library.favours(argument, side):
            t.status = "came_round"
            t.due_round = round_num + C.ANSWER_KEEPS_BEATS
        elif t.status == "answered":
            reply = mind.library.get(t.reply_id)
            if reply is not None and not mind.library.favours(reply, side):
                t.status = "settled"


def end_of_beat(mind: Persuasion, agent: AgentState, round_num: int, name_of) -> None:
    """Time passes: answers go stale, quarrels drift, questions settle in."""
    for t in agent.threads:
        if t.status in ("answered", "came_round") and round_num > t.due_round:
            t.status = "settled"
        elif t.kind == "quarrel" and t.status == "open" and round_num > t.due_round:
            t.status = "drifted"
        elif t.kind == "errand" and t.status == "open" and round_num > t.due_round:
            t.status = "missed"
        elif t.kind == "unanswered" and t.status == "open" and round_num >= t.due_round:
            t.status = "lapsed"
            mind.settle_in(agent, t, name_of(t.other), round_num)


# ── Errands ────────────────────────────────────────────────────────────────


class Directory:
    """Who a persona's goal means by "Gordon": the written residents, by any
    name they go by, neighbors in the same town first."""

    def __init__(self, agents: dict[str, list[AgentDefinition]], id_of) -> None:
        self._rows: list[tuple[str, str, str]] = []
        for town, definitions in agents.items():
            for d in definitions:
                if d.tier == "voice":
                    self._rows.extend((n, town, id_of(d.name)) for n in sorted(also_called(d.name)))

    def named_in(self, text: str, town: str, not_id: str) -> str | None:
        """The first resident mentioned in a piece of text, other than its owner."""
        hits = []
        for name, home, agent_id in self._rows:
            found_at = re.search(rf"\b{re.escape(name)}\b", text)
            if found_at and agent_id != not_id:
                hits.append((found_at.start(), home != town, agent_id))
        return min(hits)[2] if hits else None


def errands_due(
    agent: AgentState, round_num: int, total_rounds: int, directory: Directory, mind: Persuasion
) -> None:
    """Open the errands whose stretch of the run has come. ``goals.round_k``
    reads as stage k of the run, so a persona's last goal lands at the end
    whether the run is five rounds or three weeks. A persona that writes its
    own errand lines has only those errands; otherwise any goal that names
    another resident is one."""
    goals = sorted(
        (int(key.split("_")[1]), key, text) for key, text in agent.definition.goals.items()
    )
    if not goals or total_rounds < 1:
        return
    span = total_rounds / len(goals)
    known = {t.id for t in agent.threads}
    for stage, (_, key, text) in enumerate(goals):
        first, last = int(stage * span), int((stage + 1) * span) + C.ERRAND_GRACE_BEATS
        thread_id = f"goal:{agent.agent_id}:{key}"
        if thread_id in known or not first <= round_num <= last:
            continue
        line = agent.definition.says.errands.get(key)
        if line is None and agent.definition.says.errands:
            continue
        other = (line.to if line else None) or directory.named_in(
            text, agent.definition.town, agent.agent_id
        )
        if other is None:
            continue
        about = mind.library.get(line.about) if line else None
        if about is not None and about.after_news and about.after_news not in mind.landed:
            continue  # nobody asks about a letter that has not come
        agent.threads.append(
            Thread(
                id=thread_id,
                kind="errand",
                owner=agent.agent_id,
                other=other,
                argument_id=about.id if about else None,
                issue=about.issue if about else mind.model.match_issue(text),
                text=text,
                opened_round=first,
                due_round=last,
                ref=f"goal:{key}",
            )
        )


def stage_goal(definition: AgentDefinition, round_num: int, total_rounds: int) -> str | None:
    """What this persona is trying to do at this point of the run."""
    goals = sorted((int(key.split("_")[1]), text) for key, text in definition.goals.items())
    if not goals or total_rounds < 1:
        return None
    stage = min(len(goals) - 1, int(round_num * len(goals) / total_rounds))
    return goals[stage][1]
