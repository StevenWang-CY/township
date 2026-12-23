"""Run scope and authored semantics behind the living-world interface."""

import asyncio
from pathlib import Path
from types import SimpleNamespace

import frontmatter
import pytest

from backend.core.agent_loader import load_agent
from backend.core.event_bus import EventBus
from backend.core.scenario import load_scenario
from backend.core.types import AgentState, Beliefs
from backend.providers.mock import MockProvider
from backend.simulation import constants as C
from backend.simulation.attribution import from_ledger
from backend.simulation.influence import InfluenceModel
from backend.simulation.orchestrator import SimulationOrchestrator
from backend.simulation.round_manager import RoundManager
from backend.tools.schemas import build_tools

SCENARIO_DIR = Path(__file__).resolve().parents[1] / "scenarios" / "nj11-2026"


@pytest.fixture()
def scenario():
    return load_scenario(SCENARIO_DIR)


@pytest.mark.parametrize("town", ["dover", "montclair"])
def test_single_town_stream_contains_only_its_declared_cast(scenario, town, monkeypatch, tmp_path):
    monkeypatch.setenv("MOCK_DELAY_S", "0")
    monkeypatch.setenv("TOWNSHIP_RUNS_DIR", str(tmp_path / "runs"))
    monkeypatch.setenv("TOWNSHIP_CACHE_PATH", str(tmp_path / "cache.json"))
    orchestrator = SimulationOrchestrator(MockProvider(), EventBus(), scenario)
    asyncio.run(orchestrator.run_single_town(town))
    events = orchestrator._last_run_events
    started = next(event for event in events if event.type == "simulation_started")
    roster = {agent["id"] for agent in started.agents}
    assert started.towns == [town]
    assert roster == {agent.agent_id for agent in orchestrator.agent_states[town]}
    for event in events:
        if event.type in {"agent_moved", "agent_speech"}:
            assert event.agent_id in roster
            assert event.town == town
        elif event.type == "conversation_started":
            assert set(event.conversation.participants) <= roster
    for other_town, agents in orchestrator.agent_states.items():
        if other_town != town:
            assert all(not agent.opinions and not agent.conversations for agent in agents)


def test_persona_loader_preserves_authored_influence_fields(tmp_path):
    source = next((SCENARIO_DIR / "agents" / "dover").glob("*.md"))
    post = frontmatter.load(str(source))
    authored = {
        "persuadability": 0.0,
        "party_loyalty": 0.2,
        "media_diet": 0.8,
        "issue_weights": {"healthcare": 0.75, "taxes": 0.25},
        "turnout": 0.0,
        "tier": "neighbor",
        "tools": [],
    }
    post.metadata.update(authored)
    path = tmp_path / "resident.md"
    path.write_text(frontmatter.dumps(post), encoding="utf-8")
    definition = load_agent(path)
    assert {key: getattr(definition, key) for key in authored} == authored
    # Accepted frontmatter must also pass through model validation.
    post.metadata["turnout"] = 1.5
    path.write_text(frontmatter.dumps(post), encoding="utf-8")
    with pytest.raises(ValueError, match="turnout"):
        load_agent(path)


@pytest.mark.parametrize("days", [1, 3, 7])
def test_campaign_urgency_uses_authored_dates_across_trimmed_runs(scenario, days):
    full = scenario.plan_for("campaign", until_election=True)
    short = scenario.plan_for("campaign", days=days)
    manager = RoundManager(MockProvider(), EventBus(), scenario)

    def attention(spec):
        manager._begin(spec)
        return manager.ctx.model.attention

    full_by_date = {spec.date: attention(spec) for spec in full}
    for spec in short:
        if spec.date in full_by_date:
            assert attention(spec) == full_by_date[spec.date]
    election = next(spec for spec in short if spec.date == scenario.campaign.election_date)
    assert attention(election) == C.ATTENTION_CEILING
    assert attention(scenario.plan_for("quick")[0]) == 1.0


def test_deadline_fraction_is_calendar_based_even_for_a_one_day_run(scenario):
    manager = RoundManager(MockProvider(), EventBus(), scenario)
    spec = scenario.plan_for("campaign", days=1, until_election=True)[0]
    asyncio.run(manager.run_town_round("dover", [], spec, total_rounds=1))
    assert manager._days_left == 0.0
    asyncio.run(manager.run_town_round("dover", [], scenario.plan_for("quick")[0], total_rounds=1))
    assert manager._days_left == 1.0


def _resident(scenario):
    agent = AgentState(
        agent_id="test-resident",
        definition=scenario.agents["dover"][0],
        current_location="Town Center",
    )
    agent.beliefs = Beliefs(
        utilities={"mejia": 1.0, "hathaway": 0.0},
        weights={"healthcare": 1.0},
        traits={"media_diet": 0.5},
    )
    return agent


@pytest.mark.parametrize(
    ("option", "delta", "direction", "reaction"),
    [
        ("mejia", 0.5, "toward", "strengthens_current"),
        ("mejia", -0.5, "away", "weakens_current"),
        ("hathaway", 0.5, "away", "weakens_current"),
        ("hathaway", -0.5, "toward", "strengthens_current"),
    ],
)
def test_signed_news_effects_match_ledger_and_mock_explanations(
    scenario, option, delta, direction, reaction, monkeypatch
):
    monkeypatch.setenv("MOCK_DELAY_S", "0")
    model = InfluenceModel(scenario)
    agent = _resident(scenario)
    news = SimpleNamespace(
        headline="Healthcare update",
        effects=[SimpleNamespace(issue="healthcare", option=option, delta=delta)],
    )
    _, derived = model.apply_news(agent, news, 1, "news:update")
    assert derived["impact_on_vote"] == reaction
    cause = from_ledger(agent, model, 1, "mejia")[0]
    assert cause.direction == direction
    # The mock repeats the engine's account of it word for word.
    prior = {
        "phase": "opinion",
        "stance": "mejia",
        "confidence": 60,
        "reasoning": "It was the news.",
        "reason": "It was the news.",
        "influences": [cause.model_dump(exclude_none=True)],
    }
    result = asyncio.run(
        MockProvider().call_agent(
            system_prompt="You are Test Resident.",
            messages=[{"role": "user", "content": "Reflect on the news."}],
            tools=[build_tools(scenario)["FormOpinion"]],
            prior=prior,
        )
    )
    said = result["tool_use"]["input"]
    assert said["influences"][0]["direction"] == direction
    assert (said["candidate"], said["reason"]) == ("mejia", "It was the news.")


def test_offsetting_news_effects_do_not_report_a_strengthened_stance(scenario):
    model = InfluenceModel(scenario)
    agent = _resident(scenario)
    before = dict(agent.beliefs.utilities)
    news = SimpleNamespace(
        headline="Two offsetting updates",
        effects=[
            SimpleNamespace(issue="healthcare", option="mejia", delta=0.2),
            SimpleNamespace(issue="healthcare", option="mejia", delta=-0.2),
        ],
    )
    _, derived = model.apply_news(agent, news, 1, "news:mixed")
    assert agent.beliefs.utilities == pytest.approx(before)
    assert derived["impact_on_vote"] == "no_effect"


def test_news_that_reverses_the_leader_reports_a_change_of_mind(scenario):
    model = InfluenceModel(scenario)
    agent = _resident(scenario)
    agent.beliefs.utilities = {"mejia": 0.15, "hathaway": 0.0}
    news = SimpleNamespace(
        headline="A major setback",
        effects=[SimpleNamespace(issue="healthcare", option="mejia", delta=-1.0)],
    )
    _, derived = model.apply_news(agent, news, 1, "news:setback")
    assert model.readout(agent.beliefs).stance == "hathaway"
    assert derived["impact_on_vote"] == "changes_mind"
