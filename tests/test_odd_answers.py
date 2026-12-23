"""A model may answer in its own way. What can be read of it is read, the engine
says the rest itself, and nobody is lost over it: no town, no talk, no resident."""

from __future__ import annotations

import asyncio
import sys
from pathlib import Path

import pytest
from conftest import REPO_ROOT, load_millbrook_scenario
from social_stage import Stage

from backend.community.typeset import typeset
from backend.core.types import CivicAgentState
from backend.providers.mock import MockProvider
from backend.routes import chat
from backend.simulation.gods_view import GodsView
from backend.tools.schemas import (
    build_tools,
    discuss_tool,
    form_opinion_tool,
    react_to_news_tool,
    read_answer,
)

sys.path.insert(0, str(Path(REPO_ROOT) / "scripts"))
import social_report  # noqa: E402

PACKAGE = "millbrook-budget"
#: The written residents of Harlow Crossing.
VOICES = {"cass-malone", "dana-whitcomb", "rocco-disanto", "walt-hagen"}


class Odd(MockProvider):
    """The mock, whose answers all come out some other way."""

    def __init__(self, twist) -> None:
        super().__init__()
        self._delay, self._twist = 0.0, twist

    async def call_agent(self, system_prompt, *args, **kwargs):
        result = await super().call_agent(system_prompt, *args, **kwargs)
        return self._twist(result, system_prompt)


def _with(**by_tool: dict):
    """Every form filled in as before, except for these fields of it."""

    def twist(result, _):
        used = result["tool_use"]
        fields = by_tool.get(used["name"], {})
        return {**result, "tool_use": {**used, "input": used["input"] | fields}}

    return twist


def _instead(answer):
    """Something else altogether where the form should have been."""
    return lambda result, _: {**result, "tool_use": {**result["tool_use"], "input": answer}}


def _run(twist):
    return social_report.run(PACKAGE, preset="quick", provider=lambda _: Odd(twist))


def _story(town) -> list[dict]:
    """All of it, but for the name of the run and what it cost."""
    return [e.model_dump() for e in town._last_run_events[1:-1]]


@pytest.fixture(scope="module")
def plain():
    return _run(lambda result, _: result)


# ── Nobody is lost over it ─────────────────────────────────────────────────

NOTHING_IN_IT = {
    "null": _instead(None),
    "a list": _instead(["I read it twice."]),
    "plain text": _instead("I read it, and I’m where I was."),
    "a number": _instead(7),
    "an empty form": _instead({}),
    "no answer at all": lambda result, _: {**result, "tool_use": None, "text": ""},
    "half a form": lambda result, _: {**result, "tool_use": None, "text": '{"response": "I '},
    "words off the list": _with(
        ReactToNews={"emotional_response": "worried", "impact_on_vote": "strengthens"},
        Discuss={"sentiment": "concerned", "gesture": "waves"},
        FormOpinion={
            "candidate": "Somebody Else",
            "confidence": "very",
            "reasoning": "Somebody Else is right.",
            "reason": "Somebody Else is right.",
        },
    ),
    "the wrong kind of thing": _with(
        ReactToNews={"emotional_response": {"angry": 1}, "impact_on_vote": 0.5, "reasoning": None},
        Discuss={"sentiment": -1, "gesture": ["nod", "shrug"], "response": {"text": "Hi."}},
        FormOpinion={
            "candidate": 2,
            "confidence": [1, 2],
            "top_issues": 3,
            "influences": 3,
            "reasoning": None,
            "reason": ["Because."] * 2,
        },
    ),
}


@pytest.mark.parametrize("answer", NOTHING_IN_IT)
def test_an_answer_with_nothing_in_it_leaves_the_engine_its_own_words(plain, answer):
    """The mock says what the engine hands it, so a run without one usable
    answer is the same run, to the word."""
    assert _story(_run(NOTHING_IN_IT[answer])) == _story(plain)


def test_a_field_nobody_asked_for_is_nobodys_business(plain):
    more = {"mood": "fine", "trust": 11}
    twist = _with(ReactToNews=more, Discuss=more, FormOpinion=more)
    assert _story(_run(twist)) == _story(plain)


def test_a_provider_that_raises_for_one_resident_costs_that_resident_alone(plain):
    def twist(result, system_prompt):
        if "You are Dana Whitcomb" in system_prompt:
            raise RuntimeError("no such luck")
        return result

    town = _run(twist)
    rounds = {t: s.rounds_completed for t, s in town.town_summaries.items()}
    assert rounds == {t: s.rounds_completed for t, s in plain.town_summaries.items()}
    out = [a.agent_id for a in social_report.residents(town) if a.state == CivicAgentState.ERROR]
    assert out == ["dana-whitcomb"]
    kinds = [e.type for e in town._last_run_events]
    assert kinds.count("conversation_started") == kinds.count("conversation_ended") > 20


def test_one_resident_the_engine_trips_over_does_not_take_the_town_along():
    stage = Stage(load_millbrook_scenario(), "harlow-crossing")
    dana, walt = stage["dana-whitcomb"], stage["walt-hagen"]
    dana.beliefs.weights = None  # nothing in the engine can work with that
    asyncio.run(stage.manager.opinions.read_all([dana, walt], 1, 1.0))
    assert dana.state == CivicAgentState.ERROR and len(dana.opinions) == 1
    assert walt.state == CivicAgentState.IDLE and len(walt.opinions) == 2


def test_what_if_is_answered_in_other_words_too():
    """The page counts reactions by the words on the list."""

    def told(twist):
        stage = Stage(load_millbrook_scenario(), "harlow-crossing")
        stage.ctx.client = Odd(twist)
        bridge = "The bridge on Main Street has been closed to all traffic."
        return asyncio.run(GodsView(stage.ctx).inject(bridge, stage.people))

    plain = told(lambda result, _: result)
    assert len(plain) == len(load_millbrook_scenario().agents["harlow-crossing"])
    for answer in ("null", "words off the list", "the wrong kind of thing"):
        assert told(NOTHING_IN_IT[answer]) == plain, answer
    calm = told(
        _with(ReactToNews={"emotional_response": ["CONFUSED"], "impact_on_vote": "No Effect"})
    )
    assert {(r.emotional_response, r.impact_on_vote) for r in calm if r.agent_id in VOICES} == {
        ("confused", "no_effect")
    }


@pytest.mark.parametrize(
    ("form", "trust", "tone"),
    [
        ({"tone": "Hostile", "trust_delta": "-10"}, -10, "hostile"),
        ({"tone": "friendly", "trust_delta": 99, "mood": "fine"}, 15, "curious"),
        ({"tone": None, "trust_delta": None}, 0, "curious"),
        (None, 0, "curious"),
        ("They were kind.", 0, "curious"),
    ],
)
def test_a_visitor_is_remembered_however_the_form_is_filled_in(form, trust, tone):
    stage, visitor = Stage(load_millbrook_scenario(), "harlow-crossing"), chat._default_rel()
    asyncio.run(
        chat._classify_and_update_trust(
            anthropic_client=Odd(_instead(form)),
            agent_state=stage["dana-whitcomb"],
            scenario=stage.scenario,
            agent_id="dana-whitcomb",
            rel=visitor,
            user_message="Hello.",
            agent_response="Hello yourself.",
            persist=False,
        )
    )
    assert (visitor["trust"], visitor["last_classification"]) == (trust, tone)
    assert visitor["encounters"] == 1


# ── What can be read is read ───────────────────────────────────────────────


@pytest.mark.parametrize(
    ("said", "read"),
    [
        ({"impact_on_vote": "No Effect"}, {"impact_on_vote": "no_effect"}),
        ({"impact_on_vote": "strengthens-current"}, {"impact_on_vote": "strengthens_current"}),
        ({"emotional_response": ["ANGRY"]}, {"emotional_response": "angry"}),
        ({"emotional_response": "worried"}, {}),
        ({"emotional_response": None, "reasoning": " Fine. "}, {"reasoning": "Fine."}),
        ({"reasoning": "null"}, {}),
        ('{"emotional_response": "hopeful", "would_share": 1}', {"emotional_response": "hopeful"}),
        ("I read it twice.", {}),
        (None, {}),
    ],
)
def test_a_word_is_read_if_it_is_on_the_list(said, read):
    assert read_answer(said, react_to_news_tool) == read


@pytest.mark.parametrize(
    ("said", "read"),
    [
        (70, 70),
        ("70", 70),
        ("70%", 70),
        (70.6, 71),
        (140, 100),
        (-3, 0),
        (0, 0),
        # A share of something, and no telling of what.
        (0.7, None),
        ("very", None),
        (True, None),
        (float("nan"), None),
        (float("inf"), None),
        (None, None),
    ],
)
def test_a_number_is_read_however_it_is_written(said, read):
    assert read_answer({"confidence": said}, form_opinion_tool).get("confidence") == read


@pytest.mark.parametrize(
    ("said", "read"),
    [
        (["rent", None, " schools ", 3, {"a": 1}], ["rent", "schools"]),
        ("rent, schools", ["rent", "schools"]),
        ('["rent", "schools"]', ["rent", "schools"]),
        ("rent", ["rent"]),
        (3, []),
    ],
)
def test_a_list_may_come_as_text(said, read):
    assert read_answer({"top_issues": said}, form_opinion_tool)["top_issues"] == read


def test_what_somebody_cites_is_read_row_by_row():
    rows = [{"ref": "conv:1", "weight": "0.8", "direction": "Toward"}, "conv:2", None, {"ref": 4}]
    read = read_answer({"influences": rows}, form_opinion_tool)["influences"]
    assert read == [{"ref": "conv:1", "weight": 0.8, "direction": "toward"}]


def test_a_form_written_out_in_the_reply_is_filled_in_too():
    """A model without the tool either talks, which is an answer, or writes the
    form into its reply. Nobody reads that out loud."""

    def lines(twist):
        stage = Stage(load_millbrook_scenario(), "harlow-crossing")
        stage.ctx.client = Odd(twist)
        stage.play(stage["dana-whitcomb"], stage["walt-hagen"])
        return stage.log("agent_speech")

    form = '{"response": "I’ve driven it.", "sentiment": "Negative", "gesture": "shake head"}'
    said = lines(lambda result, _: {**result, "tool_use": None, "text": form})
    assert {(e.text, e.sentiment, e.gesture) for e in said} == {
        ("I’ve driven it.", "negative", "shake_head")
    }
    said = lines(lambda result, _: {**result, "tool_use": None, "text": "I've driven it."})
    assert {e.text for e in said} == {"I’ve driven it."}


def test_the_forms_ask_only_for_what_can_be_read():
    """Every type in a schema is one the reader knows."""
    for tool in (*build_tools(load_millbrook_scenario()).values(), discuss_tool):
        assert read_answer({}, tool) == {}
        for spec in tool["input_schema"]["properties"].values():
            assert spec["type"] in {"string", "integer", "number", "array"}


# ── Where a resident stands ────────────────────────────────────────────────


@pytest.fixture()
def dana():
    """(her stage, herself): with the roads, and near enough to doubt it."""
    stage = Stage(load_millbrook_scenario(), "harlow-crossing")
    stage.settle_on(stage["dana-whitcomb"], "roads", lead=0.1)
    return stage, stage["dana-whitcomb"]


def _asked(stage, agent, answer: dict):
    """One read-out, with a model that answers just this."""
    stage.ctx.client = Odd(_instead(answer))
    asyncio.run(stage.manager.opinions.read_all([agent], 1, 1.0))
    return stage.log("opinion_changed")[-1]


def test_an_option_may_be_called_what_the_prompt_calls_it(dana):
    """The prompt says "Roads & Bridge", and only the form says "roads"."""
    stage, agent = dana
    for name in ("Roads & Bridge", "roads & bridge", "Fix It First", "ROADS"):
        opinion = agent.current_opinion.model_copy(update={"candidate": "undecided"})
        said = stage.ctx.take_down(opinion, {"candidate": name}, ["roads", "undecided"])
        assert said["candidate"] == opinion.candidate == "roads", name


def test_a_name_nobody_knows_makes_nobody_undecided(dana):
    """Its reasons are for wherever it thinks it is, so they are not taken down."""
    stage, agent = dana
    held = agent.current_opinion.candidate
    event = _asked(stage, agent, {"candidate": "Somebody", "reasoning": "It has to be Somebody."})
    assert event.new_opinion.candidate == held == "roads"
    assert "Somebody" not in event.new_opinion.reasoning + event.reason


def test_with_one_place_to_be_nobody_has_to_say_where_they_are(dana):
    stage, agent = dana
    stage.settle_on(agent, "roads", lead=0.9)
    event = _asked(stage, agent, {"confidence": "81", "reasoning": "I drive it every day."})
    assert event.new_opinion.candidate == "roads" and event.new_opinion.confidence == 81
    assert event.new_opinion.reasoning == event.reason == "I drive it every day."


def _is_on_the_fence(agent, event) -> None:
    """In her own words, and by the number beside them."""
    not_sure = {typeset(line) for line in agent.definition.says.moves["wavering"]}
    assert event.new_opinion.candidate == "undecided"
    assert event.new_opinion.reasoning in not_sure
    assert event.new_opinion.reasoning.startswith(event.reason)
    assert 20 <= event.new_opinion.confidence <= 40


def test_whoever_says_where_and_not_why_gets_a_reason_for_being_there(dana):
    """The engine had one ready for staying with the roads. It will not do for
    somebody who has just let go of them, and neither will the number."""
    stage, agent = dana
    event = _asked(stage, agent, {"candidate": "Undecided"})
    assert event.old_opinion.candidate == "roads"
    _is_on_the_fence(agent, event)


def test_nor_does_anybody_start_out_undecided_with_a_case_for_the_roads(dana):
    """Her author has her start with them. A model may be less sure of it."""
    stage, agent = dana
    agent.opinions.clear()
    stage.ctx.client = Odd(_instead({"candidate": "undecided"}))
    asyncio.run(stage.manager.opinions.seed_all([agent], 0))
    _is_on_the_fence(agent, stage.log("opinion_changed")[-1])
    assert stage.mind.stance(agent) == "undecided"
