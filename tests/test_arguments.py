"""The argument library: what a package gives its residents to argue with, and
whether it gives every option as much."""

from __future__ import annotations

import copy
import json
from pathlib import Path

import pytest
from conftest import MILLBROOK_SCENARIO_DIR, load_millbrook_scenario, load_nj11_scenario

from backend.core.argument_spec import SHORT_MAX
from backend.core.scenario import load_scenario
from backend.simulation.arguments import (
    ArgumentLibrary,
    balance,
    headline_push,
    imbalances,
)
from backend.simulation.influence import InfluenceModel

LOADERS = {"nj11-2026": load_nj11_scenario, "millbrook-budget": load_millbrook_scenario}


@pytest.fixture(scope="module", params=LOADERS)
def scenario(request):
    return LOADERS[request.param]()


@pytest.fixture(scope="module")
def library(scenario):
    return ArgumentLibrary(scenario, InfluenceModel(scenario))


def test_both_packages_author_every_option(scenario, library):
    assert library.authored == set(scenario.option_ids)


def test_every_argument_is_short_enough_to_read_and_belongs_somewhere(scenario, library):
    issues = set(scenario.issue_ids)
    for argument in library.all.values():
        assert len(argument.short) <= SHORT_MAX, argument.id
        assert argument.issue in issues, argument.id
        assert len(argument.say) >= 2, f"{argument.id} can only be said one way"
        for reply_to in argument.answers:
            assert reply_to in library.all, f"{argument.id} answers unknown {reply_to}"


def test_an_answer_really_takes_the_other_side(library):
    """A reply never helps the option it is supposed to be answering for."""
    for reply in library.all.values():
        for asked in reply.answers:
            argument = library[asked]
            options = {a.option for a in library.all.values()}
            both = [
                o for o in options if library.favours(reply, o) and library.favours(argument, o)
            ]
            only_reply = [
                o for o in options if library.favours(reply, o) and not library.favours(argument, o)
            ]
            assert only_reply, f"{reply.id} does not answer {asked}"
            assert len(both) < len(options)


def test_every_option_has_as_much_to_work_with(library):
    assert imbalances(library) == [], balance(library)


def test_nothing_goes_unanswered(library):
    counts = balance(library)
    assert all(
        row["for, unanswerable"] == row["against, unanswerable"] == 0 for row in counts.values()
    )


def test_an_unfair_library_is_caught():
    scenario = load_millbrook_scenario()
    arguments = scenario.options_data["greenway"]["arguments"]
    extra = [copy.deepcopy(a) for a in arguments if a.get("against")][:2]
    for n, argument in enumerate(extra):
        argument["id"] = f"extra-{n}"
    arguments.extend(extra)
    library = ArgumentLibrary(scenario, InfluenceModel(scenario))
    assert any("against" in problem for problem in imbalances(library))


def test_a_package_without_arguments_still_has_something_to_say():
    """Positions become cases for an option, trade-offs become cases against it."""
    scenario = load_millbrook_scenario()
    for data in scenario.options_data.values():
        data["arguments"] = []
    library = ArgumentLibrary(scenario, InfluenceModel(scenario))
    assert library.authored == set()
    for option in scenario.option_ids:
        assert balance(library)[option]["for"] >= 1
        assert balance(library)[option]["against"] >= 1
    for data in scenario.options_data.values():
        data["positions"], data["tradeoffs"] = [], []
    bare = ArgumentLibrary(scenario, InfluenceModel(scenario))
    assert all(balance(bare)[o]["for"] == 1 for o in scenario.option_ids)


def test_nj11_arguments_name_their_source():
    """Claims about real candidates say which line of the package they rest on."""
    for option, data in load_nj11_scenario().options_data.items():
        for row in data["arguments"]:
            assert row.get("source"), f"{option}.{row['id']} has no source"


def _package_with(tmp_path, change) -> Path:
    import shutil

    package = tmp_path / "millbrook-budget"
    shutil.copytree(MILLBROOK_SCENARIO_DIR, package, ignore=shutil.ignore_patterns("demo"))
    path = package / "options" / "roads.json"
    data = json.loads(path.read_text(encoding="utf-8"))
    change(data["arguments"])
    path.write_text(json.dumps(data), encoding="utf-8")
    return package


@pytest.mark.parametrize(
    ("change", "message"),
    [
        (lambda rows: rows[0].update(issue="weather"), "weather"),
        (lambda rows: rows[0]["answers"].update({"roads.nowhere": ["No."]}), "roads.nowhere"),
        (lambda rows: rows[0].update(after_news="never-happened"), "never-happened"),
        (lambda rows: rows[0].update(only=["nobody-here"]), "nobody-here"),
        (lambda rows: rows[0].update(short="x" * (SHORT_MAX + 1)), "short"),
        (lambda rows: rows.append(dict(rows[0])), "eleven-minutes"),
    ],
)
def test_a_typo_in_an_argument_stops_the_package_loading(tmp_path, change, message):
    with pytest.raises(ValueError, match=message):
        load_scenario(_package_with(tmp_path, change))


def test_headline_push_adds_up_what_the_calendar_says():
    scenario = load_millbrook_scenario()
    push = headline_push(scenario, scenario.plan_for("campaign"))
    # Every headline in the package reaches the town, the Sunday one included.
    assert push == {"greenway": 0.4, "roads": 0.6, "bonds": 0.7}


def test_the_nj11_headlines_ask_no_more_for_one_party_than_for_the_other():
    scenario = load_nj11_scenario()
    push = headline_push(scenario, scenario.plan_for("campaign"))
    assert push["mejia"] == push["hathaway"], push
