"""The deterministic influence model (backend/simulation/influence.py) and
attribution (attribution.py): seeds, pushes, read-outs, ballots, digests. What
one argument does to one person is in test_exchange.py."""

from __future__ import annotations

import random

import pytest
from conftest import load_nj11_scenario

from backend.core.types import AgentDefinition, AgentState, Opinion
from backend.simulation import attribution
from backend.simulation import constants as C
from backend.simulation.arguments import ArgumentLibrary
from backend.simulation.influence import UNDECIDED_MARGIN, InfluenceModel
from backend.simulation.persuasion import Persuasion


@pytest.fixture(scope="module")
def scenario():
    return load_nj11_scenario()


@pytest.fixture(scope="module")
def model(scenario):
    return InfluenceModel(scenario)


@pytest.fixture(scope="module")
def mind(scenario, model):
    return Persuasion(model, ArgumentLibrary(scenario, model))


def _tell(mind, listener, speaker, argument_id="mejia.medicare-for-all", round_num=1, ref="conv:c"):
    return mind.hear(
        listener,
        speaker,
        mind.library[argument_id],
        role="respondent",
        ref=ref,
        round_num=round_num,
        salience={},
    )


def _defn(
    name: str, lean: str = "undecided", registration: str = "unaffiliated", concerns=None, **extra
) -> AgentDefinition:
    return AgentDefinition(
        name=name,
        town="dover",
        description="test resident",
        age=40,
        occupation="tester",
        household="solo",
        income_bracket="~$50k",
        language="English",
        political_registration=registration,
        initial_lean=lean,
        top_concerns=concerns or ["healthcare costs", "property taxes"],
        tools=["Discuss", "FormOpinion"],
        system_prompt="You are a test resident.",
        **extra,
    )


def _agent(
    model: InfluenceModel, defn: AgentDefinition, stance: str | None = None, seed: int = 1
) -> AgentState:
    rng = random.Random(seed)
    state = AgentState(
        agent_id=defn.name.lower().replace(" ", "-"), definition=defn, current_location="Town Park"
    )
    state.beliefs = model.seed(defn, rng, stance=stance)
    r = model.readout(state.beliefs)
    state.opinions.append(
        Opinion(
            candidate=r.stance,
            confidence=r.confidence,
            reasoning="seed",
            top_issues=defn.top_concerns[:3],
            round_number=0,
        )
    )
    return state


def test_issue_space_and_keyword_matching(model):
    # NJ-11 declares issues (authored in scenario.json) or falls back to positions; either way
    # a healthcare concern and an ICE headline map to distinct issues.
    health = model.match_issue("healthcare costs (no employer insurance, ACA marketplace)")
    ice = model.match_issue("ICE Enforcement Increases in Morris County")
    assert health is not None and ice is not None
    assert health != ice
    assert model.match_issue("") is None


def test_seed_is_deterministic_and_respects_the_declared_lean(model):
    d = _defn("Firm Dem", lean="mejia", registration="democrat")
    a = model.seed(d, random.Random(7))
    b = model.seed(d, random.Random(7))
    assert a.utilities == b.utilities
    assert model.readout(a).stance == "mejia"
    assert 0 <= model.readout(a).confidence <= 95


def test_it_takes_several_people_and_more_than_one_evening_to_settle(model, mind):
    listener = _agent(model, _defn("Wavering Walt", lean="undecided"), stance="undecided")
    listener.beliefs.last_top = model.undecided_id
    listener.beliefs.leaning = "hathaway"  # where they leaned last evening
    listener.beliefs.traits["persuadability"] = 0.8
    fran, gil, hal = (
        _agent(model, _defn(name, lean="mejia", registration="democrat"), stance="mejia", seed=n)
        for n, name in enumerate(("Firm Fran", "Firm Gil", "Firm Hal"))
    )
    cases = ["medicare-for-all", "twenty-five", "college-and-loans"]
    for n, case in enumerate(cases):
        assert _tell(mind, listener, fran, f"mejia.{case}", ref=f"conv:f{n}") > 0
    r = model.readout(listener.beliefs)
    assert r.top == "mejia" and r.margin >= UNDECIDED_MARGIN
    assert r.stance == "undecided", "one person's say-so settled it"
    for other in (gil, hal):
        listener.arguments["mejia.medicare-for-all"].strength = 0.2
        assert _tell(mind, listener, other, ref="conv:g") > C.SOURCE_FLOOR
    assert len(listener.beliefs.sources["mejia"]) == C.SOURCES_TO_SETTLE
    assert model.readout(listener.beliefs).stance == "undecided", "nobody turns in one evening"
    model.note_readout(listener.beliefs, "undecided")
    assert model.readout(listener.beliefs).stance == "mejia"
    refs = attribution.from_ledger(listener, model, 1, "mejia", "undecided")
    assert refs[0].ref.startswith("conv:") and refs[0].direction == "toward"
    assert refs[0].argument_id and refs[0].agent_id in ("firm-fran", "firm-gil")


def test_a_decided_mind_is_stickier_than_the_sums(model):
    """Letting go takes a smaller margin than settling did, so nobody flickers."""
    agent = _agent(model, _defn("Sticky Stu", lean="mejia", registration="democrat"), "mejia")
    others = [o for o in agent.beliefs.utilities if o != "mejia"]
    agent.beliefs.utilities = dict.fromkeys(agent.beliefs.utilities, 0.0)
    between = (C.HOLD_BAND + UNDECIDED_MARGIN) / 2
    agent.beliefs.utilities["mejia"] = between
    agent.beliefs.last_top = "mejia"
    assert model.readout(agent.beliefs).stance == "mejia"
    agent.beliefs.last_top = model.undecided_id
    agent.beliefs.sources = {"mejia": ["a", "b", "c"]}
    assert model.readout(agent.beliefs).stance == "undecided"
    assert others


def test_a_doubt_has_to_outlast_the_night(model):
    """The evening it gets close they still say what they said, only less sure.
    If it is still close the evening after, they let go."""
    agent = _agent(model, _defn("Loyal Lou", lean="mejia", registration="democrat"), "mejia")
    agent.beliefs.utilities = dict.fromkeys(agent.beliefs.utilities, 0.0)
    agent.beliefs.utilities["mejia"] = 0.6
    model.note_readout(agent.beliefs, "mejia")
    sure = model.readout(agent.beliefs).confidence
    agent.beliefs.utilities["mejia"] = C.HOLD_BAND / 2
    shaky = model.readout(agent.beliefs)
    assert shaky.stance == "mejia" and shaky.confidence < sure
    model.note_readout(agent.beliefs, "mejia")
    assert model.readout(agent.beliefs).stance == "undecided"


def test_a_dead_heat_is_not_settled_by_names_or_order(model):
    agent = _agent(model, _defn("Even Eve", lean="undecided"), stance="undecided")
    agent.beliefs.utilities = dict.fromkeys(agent.beliefs.utilities, 0.0)
    top = model.readout(agent.beliefs).top
    backwards = dict(reversed(list(agent.beliefs.utilities.items())))
    agent.beliefs.utilities = backwards
    assert model.readout(agent.beliefs).top == top
    # Different people break the same tie differently.
    tops = set()
    for n in range(20):
        agent.beliefs.salt = f"resident {n}"
        tops.add(model.readout(agent.beliefs).top)
    assert len(tops) > 1
    # And so with a tie for second place.
    seconds = set()
    for n in range(20):
        agent.beliefs.salt = f"resident {n}"
        found = []
        for utilities in (backwards, dict(reversed(list(backwards.items())))):
            agent.beliefs.utilities = utilities | {"mejia": 0.4}
            found.append(model.readout(agent.beliefs).second)
        assert found[0] == found[1]
        seconds.add(found[0])
    assert len(seconds) > 1


def test_a_change_with_nothing_new_behind_it_looks_back_a_few_days(model, mind):
    """Pushes ease between beats, so a mind can tip on a quiet day. The cause is
    the talk that did it, not the last thing that happened."""
    listener = _agent(model, _defn("Slow Sam", lean="undecided"), stance="undecided")
    fran = _agent(model, _defn("Firm Fran", lean="mejia", registration="democrat"), "mejia", 3)
    _tell(mind, listener, fran, round_num=4, ref="conv:tuesday")
    causes = attribution.from_ledger(listener, model, 8, "mejia", "undecided")
    assert causes[0].ref == "conv:tuesday"
    # Too long ago, and they have simply settled back to who they are.
    causes = attribution.from_ledger(listener, model, 40, "mejia", "undecided")
    assert causes[0].kind == "persona" and causes[0].note == attribution.SETTLED_BACK


def test_news_effect_derives_a_reaction_and_moves_utilities(model, scenario):
    agent = _agent(
        model,
        _defn("News Nadia", lean="undecided", concerns=["healthcare costs", "ACA premiums"]),
        stance="undecided",
    )
    item = scenario.news_by_id["aca-subsidies"]
    entries, reaction = model.apply_news(agent, item, round_num=1, ref="news:aca-subsidies")
    assert entries, "the headline should push at least one option"
    assert reaction["impact_on_vote"] in {
        "changes_mind",
        "strengthens_current",
        "weakens_current",
        "no_effect",
    }
    assert reaction["emotional_response"] in {
        "angry",
        "hopeful",
        "anxious",
        "indifferent",
        "confused",
    }
    assert any(e.ref == "news:aca-subsidies" for e in agent.beliefs.ledger)


def test_confidence_is_monotone_in_margin(model):
    agent = _agent(model, _defn("Mono Mo", lean="mejia", registration="democrat"), stance="mejia")
    confs = []
    for bump in (0.0, 0.2, 0.5, 1.0):
        agent.beliefs.utilities["mejia"] += bump
        confs.append(model.readout(agent.beliefs).confidence)
    assert confs == sorted(confs)
    assert model.readout(agent.beliefs).margin >= UNDECIDED_MARGIN


def test_ballot_rules_and_forced_abstention(model):
    decided = _agent(
        model, _defn("Decided Dee", lean="mejia", registration="democrat"), stance="mejia"
    )
    b = model.ballot(decided, random.Random(1), round_num=4)
    assert b.option == "mejia"
    # A resident whose turnout is 0 always abstains.
    stay_home = _agent(
        model,
        _defn("Home Hal", lean="hathaway", registration="republican", turnout=0.0),
        stance="hathaway",
    )
    assert model.ballot(stay_home, random.Random(2), round_num=4).option is None
    # Undecided but loyal → the party's option.
    loyal = _agent(
        model,
        _defn(
            "Loyal Lou", lean="undecided", registration="republican", party_loyalty=0.6, turnout=1.0
        ),
        stance="undecided",
    )
    loyal.beliefs.utilities = {o: 0.0 for o in loyal.beliefs.utilities}
    assert model.ballot(loyal, random.Random(3), round_num=4).option == "hathaway"
    # Undecided, unaffiliated, no lean → blank ballot.
    blank = _agent(model, _defn("Blank Bea", lean="undecided", turnout=1.0), stance="undecided")
    blank.beliefs.utilities = {o: 0.0 for o in blank.beliefs.utilities}
    blank.opinions[-1] = Opinion(
        candidate="undecided", confidence=20, reasoning="", top_issues=[], round_number=0
    )
    assert model.ballot(blank, random.Random(4), round_num=4).option is None


def test_of_two_with_their_badge_a_voter_marks_the_one_they_think_more_of():
    """In a primary everybody on the ballot has it, and nobody wins by being
    listed first."""
    marked = []
    for turned in (False, True):
        scenario = load_nj11_scenario()
        for option in scenario.config.options:
            option.group = "Democrat"
        if turned:
            scenario.config.options.reverse()
        model = InfluenceModel(scenario)
        loyal = _agent(model, _defn("Loyal Lou", registration="democrat"), stance="undecided")
        for favorite in model.option_ids:
            loyal.beliefs.utilities = {o: 0.1 * (o == favorite) for o in model.option_ids}
            assert model.choice(loyal) == (favorite, "party")
        # When they think the same of all of them it goes by the person.
        loyal.beliefs.utilities = dict.fromkeys(model.option_ids, 0.0)
        rows = []
        for n in range(20):
            loyal.beliefs.salt = f"voter {n}"
            rows.append(model.choice(loyal))
        marked.append(rows)
    assert marked[0] == marked[1]
    assert len(set(marked[0])) == 3


def test_validate_influences_keeps_known_refs_and_fills_from_ledger(model, mind):
    listener = _agent(model, _defn("Cite Cy", lean="undecided"), stance="undecided")
    speaker = _agent(
        model, _defn("Firm Fran", lean="mejia", registration="democrat"), stance="mejia", seed=3
    )
    _tell(mind, listener, speaker, round_num=2, ref="conv:abc")
    listener.remember("conversation", 2, "Talked with Fran about healthcare.", refs=["conv:abc"])
    valid, cited = attribution.validate_influences(
        [
            {"ref": "conv:abc", "direction": "toward", "weight": 1.7, "note": "she had numbers"},
            {"ref": "conv:nope", "weight": 1},
        ],
        listener,
        model,
        since_round=1,
        new_stance="mejia",
    )
    assert cited is True
    assert [v.ref for v in valid] == ["conv:abc"] and valid[0].weight == 1.0
    filled, cited2 = attribution.validate_influences(
        [], listener, model, since_round=1, new_stance="mejia"
    )
    assert cited2 is False and filled and filled[0].ref == "conv:abc"


def test_digest_lists_bracketed_ids_and_stays_within_the_cap(model):
    agent = _agent(model, _defn("Digest Dan", lean="undecided"), stance="undecided")
    for i in range(12):
        agent.remember(
            "conversation",
            1 + i % 2,
            f"Talked about thing {i} at length with a neighbor who had opinions.",
            refs=[f"conv:{i}"],
            salience=0.3 + (i % 3) * 0.2,
        )
    text = attribution.build_digest(agent, since_round=1, model=model, latest_round=2)
    assert "[conv:" in text
    assert len(text) <= attribution.DIGEST_CHAR_CAP
    assert "cite only the bracketed ids" in text


def test_two_runs_of_the_same_pushes_are_identical(model, mind, scenario):
    def run():
        a = _agent(model, _defn("Twin A", lean="undecided"), stance="undecided", seed=11)
        s = _agent(
            model, _defn("Firm Fran", lean="mejia", registration="democrat"), stance="mejia", seed=3
        )
        _tell(mind, a, s, ref="conv:1")
        model.apply_news(a, scenario.news_by_id["ice-enforcement"], 1, "news:ice-enforcement")
        return a.beliefs.model_dump()

    assert run() == run()
