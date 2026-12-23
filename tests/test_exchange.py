"""What a conversation does: how arguments land, wear out and get answered, and
what the people in it say and keep."""

from __future__ import annotations

import itertools
import random

import pytest
from conftest import load_millbrook_scenario
from social_stage import Stage

from backend.community import grammar, remarks
from backend.community.typeset import typeset
from backend.core.types import Thread
from backend.simulation import captions, ties
from backend.simulation import constants as C
from backend.simulation.encounters import Encounter


@pytest.fixture()
def stage():
    return Stage(load_millbrook_scenario(), "harlow-crossing")


@pytest.fixture()
def pair(stage):
    """A neighbor on the fence, and one with a side."""
    listener, speaker = stage["nancy-allen"], stage["scott-king"]
    stage.on_the_fence(listener)
    stage.settle_on(speaker, "roads")
    stage.forgets(listener, *[a for a in stage.library.all])
    return listener, speaker


# ── Landing ────────────────────────────────────────────────────────────────


def test_saying_it_again_does_less(stage, pair):
    listener, speaker = pair
    pushes = [abs(stage.hear(listener, speaker, "roads.eleven-minutes")) for _ in range(6)]
    assert pushes[0] > 0
    assert pushes == sorted(pushes, reverse=True)
    assert pushes[5] < pushes[0] / 4


def test_no_amount_of_talk_on_one_issue_is_worth_more_than_the_issue(stage, pair):
    listener, speaker = pair
    for argument in stage.library.all.values():
        # However many cases there are for debt relief, and however often.
        if argument.option != "bonds" or argument.issue != "debt" or argument.sign < 0:
            continue
        for _ in range(10):
            stage.hear(listener, speaker, argument.id)
    total = sum(e.delta for e in listener.beliefs.ledger if e.ref == "conv:t")
    ceiling = C.ARGUMENT_GAIN * (C.ISSUE_FLOOR + listener.beliefs.weights["debt"])
    assert 0 < total <= ceiling + 1e-6


def test_a_view_too_far_away_is_heard_and_not_weighed(stage, pair):
    listener, speaker = pair
    stage.settle_on(listener, "bonds", lead=C.EPS_GAP + 0.3)
    before = dict(listener.beliefs.utilities)
    assert stage.hear(listener, speaker, "roads.eleven-minutes") == 0.0
    assert listener.beliefs.utilities == before
    # They did hear it, so it can be answered, or come back to them later.
    assert listener.arguments["roads.eleven-minutes"].times == 1


def test_whoever_is_only_listening_takes_in_the_most(stage, pair):
    listener, speaker = pair
    pushes = {}
    for role in ("initiator", "respondent", "listener"):
        stage.on_the_fence(listener)
        stage.forgets(listener, "roads.eleven-minutes")
        pushes[role] = stage.hear(listener, speaker, "roads.eleven-minutes", role=role)
    assert pushes["listener"] > pushes["respondent"] > pushes["initiator"] > 0


def test_a_good_answer_takes_the_wind_out_of_a_point(stage, pair):
    listener, speaker = pair
    pushed = stage.hear(listener, speaker, "bonds.levy-cut")
    pulled = stage.mind.answer(
        listener,
        stage["dana-whitcomb"],
        stage.library["bonds.changes-nothing"],
        stage.library["bonds.levy-cut"],
        ref="conv:t",
        round_num=1,
    )
    assert pushed > 0 > pulled and abs(pulled) < pushed
    assert listener.beliefs.ledger[-1].how == "answered"


def test_every_push_names_who_made_it_and_with_what(stage, pair):
    listener, speaker = pair
    stage.hear(listener, speaker, "roads.eleven-minutes", role="listener")
    entry = listener.beliefs.ledger[-1]
    assert (entry.agent_id, entry.argument_id, entry.how) == (
        speaker.agent_id,
        "roads.eleven-minutes",
        "overheard",
    )
    assert entry.note == f"{speaker.definition.name}: Eleven extra minutes"


# ── Playing a talk ─────────────────────────────────────────────────────────


def test_a_talk_is_staged_from_beginning_to_end(stage):
    dana, walt, cass = (stage[i] for i in ("dana-whitcomb", "walt-hagen", "cass-malone"))
    record = stage.play(dana, walt, cass)
    kinds = [e.type for e in stage.bus.get_event_log() if e.type.startswith(("conv", "agent_sp"))]
    assert kinds[0] == "conversation_started" and kinds[-1] == "conversation_ended"
    started, ended = stage.log("conversation_started")[0], stage.log("conversation_ended")[0]
    talk = started.conversation
    assert talk.participants == ["dana-whitcomb", "walt-hagen", "cass-malone"]
    assert talk.roles == dict(
        zip(talk.participants, ("initiator", "respondent", "listener"), strict=True)
    )
    assert talk.why.text and talk.matter.argument_id in stage.library.all
    lines = stage.log("agent_speech")
    assert 2 <= len(lines) <= 6
    assert {line.conversation_id for line in lines} == {talk.id}
    assert [line.turn for line in lines] == sorted(line.turn for line in lines)
    assert all(line.agent_id in talk.participants and line.text for line in lines)
    assert {o.agent_id for o in ended.outcomes} == set(talk.participants)
    assert set(ended.takeaways) == set(talk.participants) and ended.town == "harlow-crossing"
    # Everyone in it keeps the same record, and nobody else has one.
    assert all(a.conversations == [record] for a in (dana, walt, cass))
    assert not stage["rocco-disanto"].conversations


def test_everyone_walks_over_to_where_the_talk_is(stage):
    dana, walt = stage["dana-whitcomb"], stage["walt-hagen"]
    dana.current_location, walt.current_location = "Harlow Plaza", "Community Fields"
    stage.play(dana, walt)
    moves = stage.log("agent_moved")
    assert [(m.agent_id, m.from_location, m.to_location) for m in moves] == [
        ("walt-hagen", "Community Fields", "Harlow Plaza")
    ]
    assert walt.current_location == "Harlow Plaza"


def test_voices_never_borrow_the_neighbors_phrases(stage):
    """Everything a written voice says, and everything they keep from a talk,
    comes from their own file or from the scenario's own arguments."""
    stock = {typeset(line) for move in grammar.MOVES.values() for line in move.every()}
    for table in (remarks.TAKEAWAYS, remarks.COMING_BACK):
        stock |= {typeset(line) for pool in table.values() for line in pool}
    for line, back in (chat for pool in remarks.SMALL_TALK.values() for chat in pool):
        stock |= {typeset(line), *map(typeset, back)}
    # "Right." is nobody's.
    stock = {line for line in stock if len(line) > 14}
    voices = [a for a in stage.people if a.definition.tier == "voice"]
    for round_num in range(1, 9):
        for n, a in enumerate(voices):
            stage.play(a, voices[(n + round_num) % 4 or n - 1], round_num=round_num)
    kept = [note for e in stage.log("conversation_ended") for note in e.takeaways.values()]
    spoken = [e.text for e in stage.log("agent_speech")]
    assert len(spoken) > 60 and kept
    spoken += kept
    for text in spoken:
        assert not any(text == line or text.startswith(f"{line} ") for line in stock), text


def test_a_quarrel_leaves_a_mark_and_making_up_moves_no_opinion(stage):
    rocco, walt = stage["rocco-disanto"], stage["walt-hagen"]
    ties.add_strain(rocco, walt, C.STRAIN_ADDED, 1)
    row = Thread(
        id="th:q",
        kind="quarrel",
        owner=rocco.agent_id,
        other=walt.agent_id,
        opened_round=1,
        due_round=30,
    )
    rocco.threads.append(row)
    before = [len(a.beliefs.ledger) for a in (rocco, walt)]
    utilities = [dict(a.beliefs.utilities) for a in (rocco, walt)]
    record = stage.play(rocco, walt, round_num=6, thread=row, kind="repair", why="repair")
    assert row.status == "repaired" and ties.strain(rocco, walt) == C.STRAIN_LEFT
    assert [len(a.beliefs.ledger) for a in (rocco, walt)] == before
    assert [a.beliefs.utilities for a in (rocco, walt)] == utilities
    assert record.matter is None and [t["move"] for t in record.turns][:2] == [
        "make_peace",
        "accept",
    ]


def test_someone_who_disagrees_with_two_who_agree_gets_an_answer(stage):
    one, two, three = (stage[i] for i in ("scott-king", "nancy-allen", "walt-hagen"))
    stage.settle_on(one, "roads")
    stage.settle_on(two, "roads")
    stage.settle_on(three, "bonds")
    spoke_up = 0
    for round_num in range(1, 60):
        meeting = Encounter([one, two, three], "Harlow Plaza")
        plan = stage.plan(meeting, round_num)
        if plan.dissenter is None:
            continue
        spoke_up += 1
        n = next(n for n, t in enumerate(plan.turns) if t.move == "chime_in")
        cut_in, reply = plan.turns[n], plan.turns[n + 1]
        assert plan.dissenter == cut_in.by == "walt-hagen"
        assert (reply.by, reply.to) == (cut_in.to, cut_in.by)
        assert reply.move in ("answer", "hold")
        caption = captions.outcome(meeting, plan, random.Random(round_num))
        assert "Walt" in caption and "not" in caption
    assert spoke_up


def test_the_same_meeting_is_planned_the_same_way_twice(stage):
    meeting = Encounter([stage["dana-whitcomb"], stage["walt-hagen"]], "Harlow Plaza")
    assert stage.plan(meeting) == stage.plan(meeting)


def test_no_line_is_repeated_inside_a_talk(stage):
    people = [a for a in stage.people]
    for round_num in range(1, 12):
        for meeting in stage.meetings(round_num):
            stage.play(*meeting.members, round_num=round_num)
    seen = {c.id: c.dialogue.split("\n") for a in people for c in a.conversations}
    assert len(seen) > 20
    for lines in seen.values():
        said = [line.split(": ", 1)[1] for line in lines if line.split(": ", 1)[1:]]
        said = [line for line in said if line]
        assert len(said) == len(set(said)), lines


# ── A talk that breaks off ─────────────────────────────────────────────────


@pytest.fixture()
def fails(stage, monkeypatch):
    """Let the model fail whoever is asked for the ``nth`` line of a talk."""
    call = stage.provider.call_agent

    def at(nth: int) -> None:
        asked = itertools.count()

        async def flaky(*args, **kwargs):
            if next(asked) == nth:
                return {"text": "", "tool_use": None, "stop_reason": "error", "error": "busy"}
            return await call(*args, **kwargs)

        monkeypatch.setattr(stage.provider, "call_agent", flaky)

    return at


def _business(owner, other, kind: str, **rest) -> Thread:
    thread = Thread(
        id="th:b",
        kind=kind,
        owner=owner.agent_id,
        other=other.agent_id,
        opened_round=1,
        due_round=30,
        **rest,
    )
    owner.threads.append(thread)
    return thread


@pytest.mark.parametrize("spoken", [0, 1, 2, 3])
def test_nobody_falls_out_over_words_that_were_never_said(stage, fails, monkeypatch, spoken):
    monkeypatch.setattr(C, "QUARREL_BASE", 1.0)
    rocco, walt = stage["rocco-disanto"], stage["walt-hagen"]
    stage.settle_on(rocco, "roads")
    stage.settle_on(walt, "bonds")
    planned = [t.move for t in stage.plan(Encounter([rocco, walt], "Harlow Plaza")).turns]
    assert planned[-2:] == ["snap", "walk_off"] and len(planned) == 4
    fails(spoken)
    record = stage.play(rocco, walt)
    assert [e.move for e in stage.log("agent_speech")] == planned[:spoken]
    assert [t["move"] for t in record.turns] == planned[:spoken] if spoken else record is None
    ended = stage.log("conversation_ended")[-1]
    assert ended.thread is None and not rocco.threads and not walt.threads
    assert ties.strain(rocco, walt) == 0.0
    assert ended.summary in (
        "Rocco and Walt did not get to finish.",
        "Rocco and Walt had to leave it there.",
        "Rocco and Walt did not get to talk after all.",
    )


def test_a_talk_nobody_said_a_word_in_is_nothing_to_remember(stage, fails):
    dana, walt = stage["dana-whitcomb"], stage["walt-hagen"]
    before = [person.model_copy(deep=True) for person in (dana, walt)]
    fails(0)
    assert stage.play(dana, walt) is None
    ended = stage.log("conversation_ended")[-1]
    assert "did not get to talk" in ended.summary and ended.takeaways == {}
    for was, person in zip(before, (dana, walt), strict=True):
        for kept in ("memories", "conversations", "contacts", "relationships_dyn", "beliefs"):
            assert getattr(person, kept) == getattr(was, kept), kept


def test_an_apology_nobody_answered_makes_no_peace(stage, fails):
    rocco, walt = stage["rocco-disanto"], stage["walt-hagen"]
    ties.add_strain(rocco, walt, C.STRAIN_ADDED, 1)
    row = _business(rocco, walt, "quarrel")
    fails(1)
    record = stage.play(rocco, walt, round_num=6, thread=row, kind="repair", why="repair")
    assert [t["move"] for t in record.turns] == ["make_peace"]
    assert row.status == "open" and ties.strain(rocco, walt) == C.STRAIN_ADDED
    ended = stage.log("conversation_ended")[-1]
    assert ended.thread is None and ended.takeaways == {}
    # They can still make up another day.
    fails(-1)
    stage.play(rocco, walt, round_num=7, thread=row, kind="repair", why="repair")
    assert row.status == "repaired"


def test_an_errand_is_done_when_the_other_one_has_answered(stage, fails):
    rocco, walt = stage["rocco-disanto"], stage["walt-hagen"]
    row = _business(rocco, walt, "errand", issue="taxes", text="Ask Walt about the taxes")
    fails(1)
    stage.play(rocco, walt, round_num=4, thread=row, why="errand")
    assert row.status == "open"
    fails(2)
    stage.play(rocco, walt, round_num=5, thread=row, why="errand")
    assert row.status == "done"
