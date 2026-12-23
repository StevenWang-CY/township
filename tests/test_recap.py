"""The account of a run says how it ended and no more: the vote as far as it got,
nobody in front who was level, and people where they were when it stopped."""

from __future__ import annotations

import asyncio

import pytest
from conftest import load_millbrook_scenario, load_nj11_scenario

from backend.core.event_bus import EventBus
from backend.core.names import full_name
from backend.core.numbers import in_words
from backend.core.types import DistrictSummary, TownSummary
from backend.providers.mock import MockProvider
from backend.simulation.district import summarize
from backend.simulation.orchestrator import SimulationOrchestrator
from backend.simulation.recap import Story, _asked, _opening_count, gather

#: Everybody in these stories, all of them written residents.
CAST = {"ann": "Ann Adams", "bob": "Bob Brook", "cy": "Cy Cole", "dee": "Dee Dunn"}
G, R, B, U = "greenway", "roads", "bonds", "undecided"


@pytest.fixture(scope="module")
def scenario():
    return load_millbrook_scenario()


# ── Runs that stop on the day of the vote ──────────────────────────────────


@pytest.fixture(scope="module")
def told_at(tmp_path_factory):
    """What is told of a run that stops after one beat of the day of the vote:
    {beat: (the account, the count)}."""
    told = {}
    with pytest.MonkeyPatch.context() as patch:
        patch.setenv("TOWNSHIP_RUNS_DIR", str(tmp_path_factory.mktemp("runs")))
        patch.setenv("TOWNSHIP_CACHE_PATH", str(tmp_path_factory.mktemp("cache") / "latest.json"))
        for beat in ("early", "evening", "night"):
            town = SimulationOrchestrator(MockProvider(), EventBus(), load_nj11_scenario())
            plan = town.scenario.plan_for("campaign", days=2)
            polling_day = next(spec.day for spec in plan if "vote" in spec.phases)
            last = next(s.round for s in plan if (s.day, s.beat) == (polling_day, beat))
            asyncio.run(town.run_full_simulation(preset="campaign", days=2, num_rounds=last + 1))
            told[beat] = town.last_recap, town.district_summary.election["district"]
    return told


def test_nobody_has_won_while_people_are_still_voting(told_at):
    recap, count = told_at["early"]
    assert count["winner"], "somebody was ahead"
    assert recap.startswith("# In this run, the four towns were still voting when it stopped\n")
    assert "The vote was still on when it stopped." in recap
    voted = sum(count["tally"].values())
    said = f"{in_words(voted).capitalize()} of the {count['eligible']} residents who could vote had done so."
    assert said in recap
    assert " chose " not in recap and "The count" not in recap


def test_nobody_is_said_to_be_at_a_loss_whom_the_day_has_not_asked_yet(told_at):
    """Three people in NJ-11 cannot vote. In the evening they are asked."""
    early, evening = told_at["early"][0], told_at["evening"][0]
    names = "Sofia Ramirez, Miguel Hernandez and Kanti Desai"
    assert f"{names} could not vote and are in no count." in early
    assert "would have chosen" not in early and "could not say" not in early
    assert f"{names} could not vote and are in no count." in evening
    assert "would have chosen" in evening


@pytest.mark.parametrize("beat", ["evening", "night"])
def test_the_vote_is_over_when_everybody_has_been_called(told_at, beat):
    """Whether or not the run went on to read out the count."""
    recap, count = told_at[beat]
    winner = load_nj11_scenario().option_label[count["winner"]]
    assert recap.startswith(f"# In this run, the four towns chose {winner} by ")
    assert "The count, town by town." in recap
    assert f"of the {count['eligible']} residents who could vote did." in recap
    assert "still" not in recap.splitlines()[0]


# ── Who was in front ───────────────────────────────────────────────────────


def _end(
    scenario, stood: dict | None = None, votes: dict | None = None, talks: int = 5
) -> DistrictSummary:
    """How a run of both towns ended: where the village stood, and how it voted
    if it did. Nobody in the other town was heard on either."""
    towns = {}
    for town, views, ballots, voters, met in (
        ("millbrook-village", stood or {}, votes, 10, talks),
        ("harlow-crossing", {}, None, 5, 0),
    ):
        count = {"mode": "straw_poll", "tally": {}, "turnout": 0.0, "eligible": voters}
        if ballots is not None:
            turnout = sum(ballots.values()) / voters
            count |= {"mode": "ballots", "tally": ballots, "turnout": turnout}
        towns[town] = TownSummary(
            town=town,
            opinion_distribution=views,
            agent_summaries=[],
            total_conversations=met,
            rounds_completed=3,
            election=count,
        )
    return summarize(scenario, towns, {}, 0.0)


#: The count has been read out.
OVER = [{"type": "election_result"}]


@pytest.mark.parametrize(
    ("votes", "headline"),
    [
        ({G: 3, R: 5, B: 1}, "the two towns chose Roads & Bridge by two votes"),
        ({G: 1, R: 4, B: 3}, "the two towns chose Roads & Bridge by one vote"),
        ({G: 4, R: 1, B: 4}, "the two towns split evenly between Greenway and Debt & Taxes"),
        ({G: 0, R: 0, B: 0}, "nobody in the two towns voted"),
    ],
)
def test_the_headline_of_a_vote(scenario, votes, headline):
    story = gather(scenario, _end(scenario, votes=votes), OVER)
    assert story.headline == f"In this run, {headline}"


@pytest.mark.parametrize("stood", [{G: 3, R: 5, U: 5}, {G: 4, R: 4, U: 2}, {G: 4, R: 4, U: 6}, {}])
def test_a_run_without_a_vote_names_nobody_in_front(scenario, stood):
    """Where people stood is written further down. Nobody has won anything."""
    story = gather(scenario, _end(scenario, stood), [])
    assert story.headline == "In this run, the two towns did not get to vote"
    assert story.when.startswith("The vote was to be on ")
    assert gather(scenario, _end(scenario, votes={G: 2}), OVER).when.startswith("The vote was on ")


def test_a_run_without_a_vote_says_where_everybody_stood(scenario):
    story = gather(scenario, _end(scenario, {G: 3, R: 5, U: 4}), [])
    where = "Millbrook Village: Roads & Bridge 5, Greenway 3 and 4 undecided."
    assert story.count == [f"Where people stood when it stopped. {where}"]


def test_a_town_where_nobody_voted_has_no_votes(scenario):
    """What it thought is no part of a count."""
    story = gather(scenario, _end(scenario, {R: 9}, votes={G: 2, R: 5}), OVER)
    assert story.count == [
        "The count, town by town. Millbrook Village: Roads & Bridge 5 and Greenway 2. "
        "Harlow Crossing: no votes.",
        "Seven of the 15 residents who could vote did.",
    ]


@pytest.mark.parametrize(
    ("talks", "said"),
    [
        (0, "They never got to talk about it."),
        (1, "They talked about it once."),
        (2, "They talked about it 2 times."),
    ],
)
def test_how_often_they_talked(scenario, talks, said):
    assert gather(scenario, _end(scenario, talks=talks), []).opening.endswith(said)


# ── Who moved, who stayed, and what they gave as a reason ──────────────────


def _tell(scenario, *events: dict) -> Story:
    cast = [{"id": i, "name": name, "tier": "voice"} for i, name in CAST.items()]
    talk = {"id": "t1", "participants": list(CAST), "location": "Town Green", "round": 1}
    started = [
        {"type": "simulation_started", "agents": cast},
        {"type": "conversation_started", "conversation": talk},
    ]
    return gather(scenario, _end(scenario), [*started, *events])


def _says(who: str, argument: str, text: str) -> dict:
    said = {"agent_id": who, "argument_id": argument, "text": text}
    return {"type": "agent_speech", "conversation_id": "t1", **said}


def _stands(who: str, was: str | None, now: str, **more) -> dict:
    old = {"candidate": was} if was else None
    row = {"agent_id": who, "old_opinion": old, "new_opinion": {"candidate": now}}
    return {"type": "opinion_changed", "round": 1, **row, **more}


def test_when_nobody_moves_it_tells_what_came_nearest_to_it(scenario):
    stuck = _says("bob", f"{R}.bridge", "I don’t have an answer to that.") | {"move": "no_answer"}
    asked = [_says("ann", f"{R}.bridge", "Who fixes the bridge?"), stuck]
    here = [_stands("ann", None, G), _stands("bob", None, U)]
    nearest = (
        "Ann Adams told Bob Brook at Town Green, “Who fixes the bridge?” "
        "Bob said, “I don’t have an answer to that.”"
    )
    assert _tell(scenario, *here, *asked).lived == [nearest]
    # Once somebody has changed their mind, that is the story.
    assert nearest not in _tell(scenario, *here, *asked, _stands("bob", U, R)).lived


def test_it_says_what_came_up_most_when_one_thing_did(scenario):
    def about(*subjects: str) -> str:
        talks = [
            {
                "type": "conversation_started",
                "conversation": {"id": f"t{n}", "matter": {"issue_label": subject}},
            }
            for n, subject in enumerate(subjects)
        ]
        return gather(scenario, _end(scenario), talks).opening

    assert about("Roads", "Roads", "Debt").endswith(" Roads came up most often.")
    assert "came up" not in about("Roads", "Roads", "Debt", "Debt")
    assert "came up" not in about("Roads")


def test_somebody_who_let_go_of_what_they_had_did_move(scenario):
    story = _tell(scenario, _stands("ann", None, G), _stands("ann", G, U))
    assert story.changed == ["Ann Adams started out with Greenway and ended undecided."]


def test_somebody_who_came_down_somewhere_is_told_of_instead(scenario):
    story = _tell(
        scenario,
        _stands("ann", None, G),
        _stands("ann", G, U),
        _stands("bob", None, U),
        _stands("bob", U, R),
    )
    assert story.changed == [
        "Bob Brook had not decided when it began and ended with Roads & Bridge."
    ]


def test_somebody_who_left_in_the_end_did_not_stay(scenario):
    """Ann kept to the greenway one evening, and gave it up the next. She is
    not told of among those who moved, because Bob and Cy moved further."""
    kept = {"agent_id": "dee", "argument_id": "roads.eleven-minutes", "note": "eleven minutes"}
    events = [
        _says("dee", "roads.eleven-minutes", "Eleven minutes. I timed it."),
        *(_stands(who, None, G) for who in ("ann", "bob", "cy")),
        _stands("ann", G, G, held_against=kept),
    ]
    stayed = _tell(scenario, *events)
    assert stayed.lived == [
        "Dee Dunn told Ann Adams, “Eleven minutes. I timed it.” Ann stayed with Greenway."
    ]
    left = _tell(scenario, *events, _stands("ann", G, U), _stands("bob", G, R), _stands("cy", G, R))
    assert not any("stayed" in line for line in left.lived)


def test_two_reasons_given_equally_often_are_neither_the_most_given(scenario):
    def because(who: str, *arguments: str) -> dict:
        causes = [{"argument_id": i, "agent_id": "dee", "direction": "toward"} for i in arguments]
        return _stands(who, None, R, influences=causes)

    said = [
        _says("dee", "roads.eleven-minutes", "Eleven minutes. I timed it."),
        _says("dee", "roads.forty-kids", "Forty kids on that bus."),
    ]
    both = ("roads.forty-kids", "roads.eleven-minutes")
    level = [because(who, *both) for who in ("ann", "bob", "cy")]
    assert _tell(scenario, *said, *level).lived == []
    ahead = [*level, because("dee", "roads.forty-kids")]
    assert _tell(scenario, *said, *ahead).lived == [
        "Four residents gave the same reason for where they stood, more than any other. "
        "Dee Dunn put it this way: “Forty kids on that bus.”"
    ]
    # Whoever put it best and then chose the other way is not the one to quote.
    turned = [*said, *ahead, _stands("dee", R, G)]
    assert not any("put it this way" in line for line in _tell(scenario, *turned).lived)
    again = _tell(scenario, *turned, _says("ann", "roads.forty-kids", "There are forty of them."))
    assert again.lived[-1].endswith("Ann Adams put it this way: “There are forty of them.”")


def test_the_question_is_asked_without_its_list_of_answers(scenario):
    asked = "Who should have the seat — Ann Adams (D), or Bob Brook (R)?"
    assert _asked(asked) == "Who should have the seat?"
    assert _asked(scenario.question) == scenario.question


@pytest.mark.parametrize(
    ("n", "said"),
    [(0, "None"), (1, "One"), (12, "Twelve"), (30, "Thirty"), (84, "Eighty-four"), (204, "204")],
)
def test_a_sentence_does_not_open_with_a_figure(n, said):
    assert _opening_count(n) == said


def test_people_have_the_names_the_pages_give_them():
    written = [
        "Rosa Chen",
        'Margaret "Peggy" O\'Brien',
        "Kantibhai “Kanti” Desai",
        "Raj & Sunita Rao",
    ]
    assert [full_name(n) for n in written] == [
        "Rosa Chen",
        "Peggy O'Brien",
        "Kanti Desai",
        "Raj and Sunita Rao",
    ]
