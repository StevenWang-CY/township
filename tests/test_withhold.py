"""Words can be left out of a recording. They can never be changed."""

from __future__ import annotations

import importlib.util
import json
import subprocess
import sys
from pathlib import Path

import pytest

REPO = Path(__file__).resolve().parents[1]
SCRIPT = REPO / "scripts" / "withhold.py"
_spec = importlib.util.spec_from_file_location("withhold", SCRIPT)
assert _spec and _spec.loader
withhold = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(withhold)

CLAIM = "The mayor told me on the phone that the pool is already sold."


def feed() -> dict:
    return {
        "events": [
            {
                "type": "simulation_started",
                "agents": [{"id": "ada", "occupation": "Clerk, First Street Church"}],
            },
            {
                "type": "agent_speech",
                "agent_id": "ada",
                "text": f"Morning. {CLAIM} I don't like it. {CLAIM}",
            },
            {
                "type": "conversation_ended",
                "takeaways": {"ada": "The pool is sold.", 'bo-"bud"-lee': "Swim now."},
            },
            {
                "type": "opinion_changed",
                "new_opinion": {"reasoning": f"{CLAIM} That settled it."},
                "influences": [{"note": "a neighbor said so"}],
            },
            {"type": "opinion_changed", "old_opinion": {"reasoning": f"{CLAIM} That settled it."}},
        ]
    }


def test_a_sentence_left_out_is_marked_and_nothing_else_changes():
    out, tally = withhold.withhold(
        feed(), [{"index": 1, "field": "text", "omit": [CLAIM, "I don't like it."]}]
    )
    assert out["events"][1]["text"] == "Morning. […]"
    assert tally["sentences left out"] == 2
    assert out["events"][2] == feed()["events"][2]


def test_the_same_words_go_wherever_they_stand():
    out, _ = withhold.withhold(
        feed(), [{"index": 3, "field": "new_opinion.reasoning", "omit": [CLAIM]}]
    )
    assert out["events"][3]["new_opinion"]["reasoning"] == "[…] That settled it."
    assert out["events"][4]["old_opinion"]["reasoning"] == "[…] That settled it."
    assert CLAIM not in json.dumps(out)


def test_a_whole_field_can_go():
    entries = [
        {"index": 2, "field": 'takeaways.bo-"bud"-lee', "drop": True},
        {"index": 3, "field": "influences[0].note", "drop": True},
    ]
    out, _ = withhold.withhold(feed(), entries)
    assert out["events"][2]["takeaways"] == {"ada": "The pool is sold."}
    assert out["events"][3]["influences"][0]["note"] == "[…]"


def test_facts_can_be_corrected_but_words_cannot():
    out, _ = withhold.withhold(
        feed(), [{"index": 0, "field": "agents[0].occupation", "set": "Church clerk"}]
    )
    assert out["events"][0]["agents"][0]["occupation"] == "Church clerk"
    for field in ("text", "new_opinion.reasoning", "takeaways.ada"):
        index = {"text": 1, "new_opinion.reasoning": 3, "takeaways.ada": 2}[field]
        with pytest.raises(ValueError, match="not replaced"):
            withhold.withhold(feed(), [{"index": index, "field": field, "set": "Something nicer."}])


def test_a_name_can_be_withheld_but_only_in_brackets():
    at = {"index": 1, "field": "text", "name": "The mayor", "as": "[Somebody]"}
    out, _ = withhold.withhold(feed(), [at])
    assert out["events"][1]["text"].startswith("Morning. [Somebody] told me")
    with pytest.raises(ValueError, match="square brackets"):
        withhold.withhold(feed(), [{**at, "as": "Somebody"}])


def test_a_name_goes_everywhere_when_no_field_is_given():
    entries = [
        {"index": 1, "field": "text", "omit": [CLAIM]},
        {"name": "The mayor", "as": "[Somebody]"},
        {"name": "First Street Church", "as": "[the church]"},
    ]
    f = feed()
    f["events"][2]["takeaways"]["ada"] = "The mayor swims."
    out, tally = withhold.withhold(f, entries)
    assert out["events"][0]["agents"][0]["occupation"] == "Clerk, [the church]"
    assert out["events"][2]["takeaways"]["ada"] == "[Somebody] swims."
    assert tally["names withheld"] == 2
    # The copies of a sentence go before the name in them does.
    assert out["events"][4]["old_opinion"]["reasoning"] == "[…] That settled it."
    with pytest.raises(ValueError, match="word for word"):
        withhold.withhold(feed(), [{"name": "The governor", "as": "[Somebody]"}])


def test_a_name_in_a_field_that_was_left_out_needs_nothing():
    entries = [
        {"index": 2, "field": "takeaways.ada", "drop": True},
        {"index": 2, "field": "takeaways.ada", "name": "The pool", "as": "[It]"},
    ]
    out, tally = withhold.withhold(feed(), entries)
    assert "ada" not in out["events"][2]["takeaways"]
    assert tally["names withheld"] == 0


def test_the_recording_itself_has_fields_too():
    f = {**feed(), "summary": {"towns": [{"church": "First Street Church"}]}}
    out, _ = withhold.withhold(f, [{"field": "summary.towns[0].church", "drop": True}])
    assert out["summary"]["towns"][0]["church"] == "[…]"


def test_a_list_that_does_not_match_is_refused():
    for entry in (
        {"index": 1, "field": "text", "omit": ["The mayor told me the pool is sold."]},
        {"index": 1, "field": "words", "omit": [CLAIM]},
        {"index": 99, "field": "text", "omit": [CLAIM]},
    ):
        with pytest.raises(ValueError, match="event"):
            withhold.withhold(feed(), [entry])


def test_a_piece_that_can_still_be_read_is_pointed_out():
    f = feed()
    f["events"][3]["reason"] = CLAIM[:50] + "…"
    entries = [{"index": 1, "field": "text", "omit": [CLAIM]}]
    out, _ = withhold.withhold(f, entries)
    [where] = withhold.traces(out, entries)
    assert where.startswith("events[3].reason")


def test_a_short_sentence_goes_where_it_is_listed_and_is_pointed_out_elsewhere():
    """ "She did not." may be about anybody, so it is not left out unasked."""
    recording = {
        "events": [
            {
                "type": "agent_speech",
                "agent_id": "ada",
                "text": "Did she vote for it? She did not.",
            },
            {"type": "agent_speech", "agent_id": "ada", "text": "Mine called. She did not."},
        ]
    }
    entries = [{"index": 0, "field": "text", "omit": ["She did not."]}]
    after, _ = withhold.withhold(recording, entries)
    assert [e["text"] for e in after["events"]] == [
        "Did she vote for it? […]",
        "Mine called. She did not.",
    ]
    assert withhold.traces(after, entries) == ["events[1].text: 'She did not.'"]


def test_scraps_of_markup_are_swept_up():
    f = feed()
    f["events"][1]["text"] = 'It guts us.</reasoning>\n<parameter name="magnitude">major'
    out, tally = withhold.withhold(f, [])
    assert out["events"][1]["text"] == "It guts us."
    assert tally["scraps of markup removed"] == 1


@pytest.mark.parametrize("layout", [{"indent": 2}, {"separators": (",", ":")}, {}])
def test_the_file_keeps_its_layout(tmp_path: Path, layout: dict):
    recording, listed = tmp_path / "feed.json", tmp_path / "list.json"
    recording.write_text(json.dumps(feed(), ensure_ascii=False, **layout) + "\n")
    listed.write_text(json.dumps([{"index": 1, "field": "text", "omit": [CLAIM]}]))
    args = [sys.executable, str(SCRIPT), "--feed", str(recording), "--list", str(listed)]
    subprocess.run(args, check=True, capture_output=True)
    assert CLAIM in recording.read_text(), "nothing is written unless asked"
    subprocess.run([*args, "--write"], check=True, capture_output=True)
    out = recording.read_text()
    want = feed()
    want["events"][1]["text"] = "Morning. […] I don't like it. […]"
    want["events"][3]["new_opinion"]["reasoning"] = want["events"][4]["old_opinion"][
        "reasoning"
    ] = "[…] That settled it."
    assert out == json.dumps(want, ensure_ascii=False, **layout) + "\n"
