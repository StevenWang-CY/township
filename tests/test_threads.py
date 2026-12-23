"""Unfinished business: a point somebody could not answer, whoever helps them
with it, and what happens when nobody does."""

from __future__ import annotations

from types import SimpleNamespace

import pytest
from conftest import load_millbrook_scenario
from social_stage import Stage

from backend.core.types import AgentState, Contact, Thread
from backend.simulation import constants as C
from backend.simulation import threads, ties
from backend.simulation.encounters import Encounter

ASKED = "roads.nothing-new"  # "Ten years on, nothing new"
REPLY = "roads.everyone-uses-them"


@pytest.fixture()
def stage():
    return Stage(load_millbrook_scenario(), "harlow-crossing")


@pytest.fixture()
def stuck(stage):
    """Nancy is for the roads, and Frank has just asked her what is new in it."""
    nancy, frank, brian = (stage[i] for i in ("nancy-allen", "frank-bruno", "brian-baker"))
    for agent in (nancy, brian):
        stage.settle_on(agent, "roads")
    stage.settle_on(frank, "greenway")
    stage.forgets(nancy, REPLY, "roads.pothole-tax", "roads.culvert-nine")
    question = Thread(
        id="th:first",
        kind="unanswered",
        owner=nancy.agent_id,
        other=frank.agent_id,
        argument_id=ASKED,
        issue="development",
        opened_round=2,
        due_round=2 + C.QUESTION_BEATS[0],
        ref="conv:first",
    )
    nancy.threads.append(question)
    nancy.contacts[frank.agent_id] = Contact(last_round=2)
    return nancy, frank, brian, question


def test_a_friend_gives_an_answer_and_it_is_taken_back(stage, stuck, monkeypatch):
    nancy, frank, brian, question = stuck
    for heat in ("QUARREL_BASE", "QUARREL_HEAT"):
        monkeypatch.setattr(C, heat, 0.0)  # today they keep their tempers
    assert threads.help_from(stage.mind, nancy, brian) is question
    record = stage.play(nancy, brian, round_num=4, thread=question, kind="homework", why="help")
    assert [t["move"] for t in record.turns][:2] == ["ask_for_help", "supply"]
    assert question.status == "answered" and question.helper_id == brian.agent_id
    assert threads.owed(nancy, frank.agent_id) is question

    record = stage.play(nancy, frank, round_num=6, thread=question, kind="return", why="answer")
    assert record.turns[0]["move"] == "come_back"
    assert record.turns[0]["argument"] == question.reply_id
    assert question.status == "returned"
    shown = stage.log("conversation_ended")[-1].thread
    assert (shown.kind, shown.status, shown.owner) == ("unanswered", "returned", nancy.agent_id)


def test_somebody_elses_conversation_can_hold_the_answer(stage, stuck):
    nancy, _, brian, question = stuck
    found = threads.overhear(stage.mind, nancy, brian, stage.library[REPLY], round_num=5)
    assert found is question
    assert question.status == "answered" and question.reply_id == REPLY


def test_the_other_side_cannot_help(stage, stuck):
    nancy, _, _, _ = stuck
    rival = stage["rosa-martínez"] if "rosa-martínez" in stage.by_id else stage["dave-roberts"]
    stage.settle_on(rival, "greenway")
    assert threads.help_from(stage.mind, nancy, rival) is None


def test_with_nobody_to_ask_the_point_sinks_in_and_cites_that_first_talk(stage, stuck):
    nancy, _, _, question = stuck
    before = nancy.beliefs.utilities["roads"]
    names = stage.ctx.names
    for round_num in range(3, question.due_round):
        threads.end_of_beat(stage.mind, nancy, round_num, names.get)
        assert question.status == "open"
    threads.end_of_beat(stage.mind, nancy, question.due_round, names.get)
    assert question.status == "lapsed"
    entry = nancy.beliefs.ledger[-1]
    assert (entry.ref, entry.how, entry.argument_id) == ("conv:first", "no_answer", ASKED)
    assert nancy.beliefs.utilities["roads"] < before


def test_the_answer_in_the_paper_does_not_always_come_from_the_same_side():
    """Whoever has not decided may find an answer from any side in it. Which one
    goes by the person, however the options are listed."""
    pushes = SimpleNamespace(issue="debt", option="bonds", delta=-0.5)
    item, found = SimpleNamespace(effects=[pushes]), []
    for turned in (False, True):
        scenario = load_millbrook_scenario()
        if turned:
            scenario.config.options.reverse()
        stage, replies = Stage(scenario, "harlow-crossing"), {}
        for agent in stage.people:
            stage.on_the_fence(agent)
            question = Thread(
                id="th:first",
                kind="unanswered",
                owner=agent.agent_id,
                other="frank-bruno",
                argument_id="bonds.levy-cut",
                issue="debt",
                opened_round=1,
                due_round=9,
                ref="conv:first",
            )
            agent.threads = [question]
            threads.read_in_the_news(stage.mind, agent, item, "news:warning", 2)
            assert question.status == "answered"
            replies[agent.agent_id] = question.reply_id
        found.append(replies)
    assert found[0] == found[1]
    assert {reply.partition(".")[0] for reply in found[0].values()} == set(scenario.option_ids)


def test_one_open_question_at_a_time(stage, stuck):
    nancy, frank, _, _ = stuck
    assert not threads.cares(stage.mind, nancy, stage.library["roads.same-miles"])
    for round_num in range(3, 9):
        meeting = Encounter([frank, nancy], "Community Fields")
        assert stage.plan(meeting, round_num).question is None or (
            stage.plan(meeting, round_num).question.owner != nancy.agent_id
        )


def test_changing_sides_turns_a_question_into_something_to_own_up_to(stage, stuck):
    nancy, frank, _, question = stuck
    stage.settle_on(nancy, "greenway")
    threads.after_a_change(stage.mind, nancy, round_num=5)
    assert question.status == "came_round"
    record = stage.play(nancy, frank, round_num=6, thread=question, kind="return", why="answer")
    assert record.turns[0]["move"] == "own_up"
    assert question.status == "returned"


def test_unfinished_business_survives_a_checkpoint(stage, stuck):
    nancy, frank, _, _ = stuck
    ties.add_strain(nancy, frank, 0.45, 2)
    again = AgentState.model_validate(nancy.model_dump(mode="json"))
    assert again == nancy
    assert threads.open_question(again).other == frank.agent_id
    assert again.contacts[frank.agent_id].strain == 0.45


def test_a_state_saved_before_any_of_this_still_loads(stage):
    saved = stage["dana-whitcomb"].model_dump(mode="json")
    for added in ("arguments", "contacts", "threads", "would_have_chosen"):
        saved.pop(added)
    saved["beliefs"].pop("sources")
    saved["beliefs"].pop("salt")
    saved["beliefs"]["habituation"] = {"walt-hagen|taxes": 3}
    dana = AgentState.model_validate(saved)
    assert dana.threads == [] and dana.contacts == {}
    # Asked what they know, they know what someone like them would.
    assert stage.mind.know(dana)
    assert stage.mind.model.readout(dana.beliefs).stance == "roads"
