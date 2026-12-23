"""The campaign calendar: expansion is deterministic, complete and shaped
the way the engine, the API and the frontend expect."""

from __future__ import annotations

import pytest
from conftest import load_nj11_scenario

from backend.core.scenario import ScenarioConfig, load_scenario_with_fallback
from backend.simulation.calendar import campaign_facts, expand_campaign


@pytest.fixture(scope="module")
def nj11():
    return load_nj11_scenario()


def test_expansion_is_deterministic_and_covers_every_day(nj11):
    a = expand_campaign(nj11.config)
    b = expand_campaign(nj11.config)
    assert [r.model_dump() for r in a] == [r.model_dump() for r in b]
    days = sorted({r.day for r in a})
    assert days == list(range(1, 23)), "21 campaign days plus one aftermath day"
    assert [r.round for r in a] == list(range(len(a)))
    assert a[0].phases[0] == "seed" and all("seed" not in r.phases for r in a[1:])
    # Every day starts with its weather, once.
    for d in days:
        beats = [r for r in a if r.day == d]
        assert beats[0].weather is not None
        assert all(r.weather is None for r in beats[1:])
    assert 60 <= len(a) <= 70


def test_day_types_election_and_aftermath(nj11):
    plan = expand_campaign(nj11.config)
    election = [r for r in plan if r.date == "2026-04-16"]
    assert [r.beat for r in election] == ["early", "midday", "evening", "night"]
    assert election[-1].phases == ["results"]
    assert all("vote" in r.phases for r in election[:-1])
    after = [r for r in plan if r.date == "2026-04-17"]
    assert len(after) == 1 and after[0].phases == ["aftermath"]
    sundays = [r for r in plan if r.weekday == "sunday"]
    assert sundays and any("reflect" in r.phases for r in sundays)
    assert all(
        r.weekday in ("monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday")
        for r in plan
    )


def test_news_and_events_land_on_their_days(nj11):
    plan = expand_campaign(nj11.config)
    by_news = {
        nid: [r.day for r in plan if nid in r.news_ids]
        for nid in ("aca-subsidies", "ice-enforcement", "property-tax", "bond-record")
    }
    assert by_news["aca-subsidies"] == [2]
    assert by_news["ice-enforcement"] == [6]
    assert by_news["property-tax"] == [12]
    assert by_news["bond-record"] == [18]
    # Beats without a scheduled item drop the news phase entirely.
    assert all(("news" in r.phases) == bool(r.news_ids) for r in plan)
    debate = [r for r in plan if r.event and r.event["kind"] == "debate"]
    assert (
        len(debate) == 1 and debate[0].day == 12 and debate[0].label == "Debate night in Montclair"
    )
    assert "debate-night" in debate[0].news_ids and "news" in debate[0].phases


def test_events_land_on_the_weekdays_their_labels_promise(nj11):
    plan = expand_campaign(nj11.config)
    by_kind = {}
    for r in plan:
        if r.event:
            by_kind.setdefault(r.event["kind"], r)
    assert by_kind["market"].weekday == "saturday"
    assert by_kind["fair"].weekday == "saturday"
    assert by_kind["canvass"].weekday in {"saturday", "sunday"}
    assert by_kind["debate"].weekday not in {"saturday", "sunday"}
    assert by_kind["rally"].day < max(r.day for r in plan if r.day is not None)


def test_days_and_until_election_controls(nj11):
    short = expand_campaign(nj11.config, days=5)
    assert sorted({r.date for r in short})[0] == "2026-04-12"
    assert any(r.date == "2026-04-16" for r in short), "the election is always reached"
    assert short[0].phases[0] == "seed"
    trimmed = expand_campaign(nj11.config, until_election=True)
    assert max(r.date for r in trimmed) == "2026-04-16"
    with pytest.raises(ValueError):
        expand_campaign(nj11.config, days=0)


def test_presets_and_facts(nj11):
    assert nj11.presets == ["quick", "campaign"]
    assert [r.round for r in nj11.plan_for("quick")] == [0, 1, 2, 3, 4]
    assert len(nj11.plan_for("campaign")) == len(expand_campaign(nj11.config))
    facts = campaign_facts(nj11.config)
    assert facts and facts["days"] == 22 and facts["election_date"] == "2026-04-16"
    with pytest.raises(ValueError):
        nj11.plan_for("weekly")


def test_scenario_without_campaign_only_has_the_quick_preset(nj11):
    raw = nj11.config.model_dump()
    raw.pop("campaign")
    cfg = ScenarioConfig.model_validate(raw)
    assert cfg.campaign is None
    with pytest.raises(ValueError):
        expand_campaign(cfg)


def test_millbrook_campaign_expands():
    sc = load_scenario_with_fallback("millbrook-budget")
    plan = sc.plan_for("campaign")
    assert sorted({r.day for r in plan}) == list(range(1, 12))
    assert any(r.phases == ["results"] for r in plan)


@pytest.mark.parametrize("package", ["nj11-2026", "millbrook-budget"])
def test_every_scheduled_headline_is_read_out_once(package):
    """A headline is only heard on a beat that has a news phase. One that is
    scheduled and never heard changes a campaign without anybody noticing."""
    scenario = load_scenario_with_fallback(package)
    plan = scenario.plan_for("campaign")
    heard = [(r.day, news_id) for r in plan if "news" in r.phases for news_id in r.news_ids]
    schedule = scenario.campaign.news_schedule
    assert [row for row in heard if row[1] in {s.news_id for s in schedule}] == [
        (s.day, s.news_id) for s in schedule
    ]


@pytest.mark.parametrize(
    ("day", "beat", "lands_on"),
    [
        (8, "morning", "morning"),  # a Sunday morning, which has no news of its own
        (8, "midday", "morning"),  # a Sunday has no midday, and no news at all
        (8, None, "morning"),
        (5, None, "midday"),  # a weekday's news comes at midday
        (5, "midnight", "midday"),
        (5, "evening", "evening"),
    ],
)
def test_a_headline_brings_the_news_to_the_beat_it_lands_on(day, beat, lands_on):
    raw = load_scenario_with_fallback("millbrook-budget").config.model_dump()
    raw["campaign"]["news_schedule"] = [{"day": day, "beat": beat, "news_id": "pension-warning"}]
    carrying = [r for r in expand_campaign(ScenarioConfig.model_validate(raw)) if r.news_ids]
    assert [(r.day, r.beat, r.phases[0]) for r in carrying] == [(day, lands_on, "news")]


def test_two_events_cannot_share_a_beat():
    raw = load_scenario_with_fallback("millbrook-budget").config.model_dump()
    fair = {"day": 3, "beat": "evening", "kind": "fair", "label": "Pie supper"}
    raw["campaign"]["events"] = [fair, {**fair, "label": "Town hall"}]
    with pytest.raises(ValueError, match="'Pie supper' and 'Town hall' are at the same time"):
        ScenarioConfig.model_validate(raw)
    # Without a beat of its own, an event takes the next free one.
    raw["campaign"]["events"] = [fair, {**fair, "beat": None, "label": "Town hall"}]
    plan = expand_campaign(ScenarioConfig.model_validate(raw))
    assert {r.label for r in plan if r.day == 3 and r.event} == {"Pie supper", "Town hall"}
