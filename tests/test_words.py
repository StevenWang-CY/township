"""What people sound like: the neighbors' phrase book, the voices' own lines,
and the captions over a conversation."""

from __future__ import annotations

import re
import sys
from pathlib import Path

import pytest
from conftest import REPO_ROOT, load_millbrook_scenario, load_nj11_scenario
from social_stage import Stage

from backend.community import grammar, remarks
from backend.community.typeset import typeset
from backend.core.names import spoken_name
from backend.core.types import VOICE_MOMENTS
from backend.simulation import captions
from backend.simulation.accounts import heard
from backend.simulation.arguments import ArgumentLibrary
from backend.simulation.exchange import Turn
from backend.simulation.influence import InfluenceModel
from backend.simulation.words import Spoken, Words, _theirs

sys.path.insert(0, str(Path(REPO_ROOT) / "scripts"))
import social_report  # noqa: E402

LOADERS = {"nj11-2026": load_nj11_scenario, "millbrook-budget": load_millbrook_scenario}
PRONOUNS = re.compile(r"\b(he|she|him|her|his|hers)\b", re.I)


@pytest.fixture(scope="module", params=LOADERS)
def scenario(request):
    return LOADERS[request.param]()


def _voices(scenario):
    return [d for people in scenario.agents.values() for d in people if d.tier == "voice"]


def _phrases():
    """(where it is used, the line) for everything a neighbor can say."""
    for name, move in grammar.MOVES.items():
        for line in move.every():
            yield name, line
    chats = [*remarks.SMALL_TALK.values(), *remarks._trades().values()]
    for line, back in (chat for pool in chats for chat in pool):
        yield "small talk", line
        for reply in back:
            yield "what comes back", reply
    for table in (
        remarks.COMING_BACK,
        remarks._getaways(),
        remarks.TAKEAWAYS,
        remarks.GOOD_NEWS,
        remarks.BAD_NEWS,
        remarks.ASKED_ABOUT_NEWS,
        remarks.WHEN_TORN,
        remarks.AFTER,
        remarks.BALLOTS,
        {"not yet": remarks.NOT_YET},
        *remarks.REASONS.values(),
    ):
        for name, lines in table.items():
            for line in lines:
                yield name, line


# ── The neighbors ──────────────────────────────────────────────────────────


def test_every_move_can_be_made_many_ways():
    for name, move in grammar.MOVES.items():
        if name in ("seek_out", "small_talk"):  # written per persona, and with its reply
            continue
        assert len(set(move.every())) >= 7, name
        assert len(move.leads) + len(move.lines) >= 5, f"{name}: too few that fit anywhere"


def test_a_phrase_is_written_once():
    """The same words twice in one place would only come up twice as often."""
    for name, move in grammar.MOVES.items():
        for lines in (move.leads, move.lines, move.elsewhere, *move.instead.values()):
            assert len(set(lines)) == len(lines), name
    said = [line for pool in remarks.SMALL_TALK.values() for line, _ in pool]
    said += [line for pool in remarks._trades().values() for line, _ in pool]
    assert len(set(said)) == len(said)


def test_neighbors_speak_in_sentences():
    for name, line in _phrases():
        start = line.lstrip("“{")
        assert re.match(r"[A-Z]|\w+\}", start), f"{name}: {line}"
        # A slot at the end is filled with a sentence.
        assert line[-1] in ".!?”}", f"{name}: {line}"
        assert "'" not in line and '"' not in line and "..." not in line, f"{name}: {line}"
        assert len(line) <= 110, f"{name}: {line}"


def test_the_phrase_book_knows_nothing_about_any_scenario():
    """No option, town or person is named in code, and no line belongs to one
    kind of neighbor."""
    text = "\n".join(line for _, line in _phrases()).lower()
    for load in LOADERS.values():
        scenario = load()
        names = {scenario.option_label[o] for o in scenario.option_ids}
        names |= {t["name"] for t in scenario.towns.values()}
        for name in names:
            assert name.lower() not in text, name
    assert not re.search(r"\b(hermano|beta|mija|amigo|namaste|oy|ciao)\b", text)


def test_everybody_has_something_to_say_about_their_work(scenario):
    for d in (d for people in scenario.agents.values() for d in people if d.tier != "voice"):
        assert remarks.about_work(d.occupation), d.occupation
        for stop in d.routine:
            assert remarks.off_to(stop["activity"]), stop["activity"]


def test_neighbors_do_not_all_talk_alike(scenario):
    """Each has a manner by lot, and of its lines a few that are theirs."""
    neighbors = [
        a
        for t in scenario.town_ids
        for a in Stage(scenario, t).people
        if a.definition.tier != "voice"
    ]
    manners = {grammar.MANNERS.index(Words.manner(a.agent_id)) for a in neighbors}
    assert manners == set(range(len(grammar.MANNERS)))
    agree = grammar.MOVES["agree"]
    for manner in grammar.MANNERS:
        alike = [a for a in neighbors if Words.manner(a.agent_id) == manner]
        theirs = {tuple(_theirs(a, agree, manner)) for a in alike}
        assert all(len(lines) == (len(agree.also[manner]) + 1) // 2 for lines in theirs)
        assert len(alike) < 4 or len(theirs) > 1, manner


# ── The voices ─────────────────────────────────────────────────────────────


def test_every_voice_has_words_for_every_moment(scenario):
    for d in _voices(scenario):
        wanted = set(VOICE_MOMENTS) - (set() if not d.can_vote else {"outside"})
        assert set(d.says.moves) == wanted, f"{d.name}: {wanted ^ set(d.says.moves)}"
        assert len(d.says.arguments) >= 3, f"{d.name} has nothing of their own to argue"


def test_no_two_voices_share_a_line(scenario):
    """A line that could be anybody's is nobody's. Short answers excepted."""
    owner: dict[str, str] = {}
    for d in _voices(scenario):
        lines = [line for rows in d.says.arguments.values() for line in rows]
        lines += [line for m, rows in d.says.moves.items() for line in rows if len(line) > 28]
        for line in lines:
            assert line not in owner or owner[line] == d.name, (
                f"{owner.get(line)} / {d.name}: {line}"
            )
            owner[line] = d.name


def test_voices_argue_only_with_what_the_package_says(scenario):
    ids = {
        f"{option}.{row['id']}"
        for option, data in scenario.options_data.items()
        for row in data["arguments"]
    }
    for d in _voices(scenario):
        assert set(d.says.arguments) <= ids, d.name


def test_a_reason_makes_sense_as_the_first_thing_anyone_says(scenario):
    """Any of these may open a subject, so none may lean on what came before."""
    reasons = [
        line
        for data in scenario.options_data.values()
        for row in data["arguments"]
        for line in row["say"]
    ]
    reasons += [x for d in _voices(scenario) for rows in d.says.arguments.values() for x in rows]
    for line in reasons:
        assert not re.match(r"(It|That|Those|This)([’']s| is| was| isn)\b", line), line


def test_residents_who_cannot_vote_say_so_and_only_they_do():
    outside = {d.name for d in _voices(load_nj11_scenario()) if not d.can_vote}
    assert outside == {"Miguel Hernandez", "Sofia Ramirez", 'Kantibhai "Kanti" Desai'}
    assert all(d.can_vote for d in _voices(load_millbrook_scenario()))


def test_nobody_talks_about_someone_to_their_face(scenario):
    town = scenario.town_ids[0]
    stage = Stage(scenario, town)
    voices = [a for a in stage.people if a.definition.tier == "voice"]
    for a in voices:
        for b in voices:
            if a is b:
                continue
            talk = _talking(stage, a, b)
            called = stage.ctx.words.called(b.agent_id)
            for n in range(12):
                line = stage.ctx.words.line(Turn(a.agent_id, "small_talk", b.agent_id), n, talk)
                assert not re.search(rf"\b{re.escape(called)}\b", line or ""), line


def _talking(stage, *people):
    from backend.simulation.words import Talking

    return Talking("t", list(people), 12, "rain", stage.town)


# ── The captions ───────────────────────────────────────────────────────────


@pytest.fixture(scope="module")
def played(scenario):
    stage = Stage(scenario, scenario.town_ids[0])
    for round_num in range(1, 14):
        for meeting in stage.meetings(round_num):
            stage.play(
                *meeting.members,
                round_num=round_num,
                thread=meeting.thread,
                kind=meeting.kind,
                why=meeting.why,
            )
    return stage


def test_captions_are_short_and_guess_nobody(played):
    lines = [e.conversation.why.text for e in played.log("conversation_started")]
    lines += [e.summary for e in played.log("conversation_ended")]
    assert len(lines) > 40
    for line in lines:
        assert 0 < len(line) <= captions.LIMIT and line.endswith((".", "…")), line
        assert not PRONOUNS.search(line), line


def test_nobody_says_the_same_thing_twice_to_the_same_person(played):
    heard: dict[tuple, list[str]] = {}
    repeats = total = 0
    for talk in {c.id: c for a in played.people for c in a.conversations}.values():
        for turn, line in zip(talk.turns, talk.dialogue.split("\n"), strict=True):
            text = line.split(": ", 1)[1] if ": " in line else ""
            if not turn["argument"] or not text:
                continue
            said = heard.setdefault((turn["by"], turn["to"]), [])
            total += 1
            repeats += text in said
            said.append(text)
    assert total > 60
    assert repeats / total < 0.02


@pytest.fixture(scope="module")
def campaign(scenario):
    """Every conversation of a whole campaign."""
    return social_report.run(scenario.id)


def test_people_take_turns_and_a_question_gets_an_answer(campaign):
    asked = 0
    for talk in social_report.talks(campaign):
        lines = [x.partition(": ")[2] for x in talk.dialogue.split("\n")]
        said = [(t, x) for t, x in zip(talk.turns, lines, strict=True) if x]
        for (one, _), (two, _) in zip(said, said[1:], strict=False):
            assert one["by"] != two["by"], talk.dialogue
            if one["move"] == "ask":
                asked += 1
                assert two["by"] == one["to"], talk.dialogue
    assert asked


def test_agreeing_keeps_to_the_point(campaign):
    """A second reason is about the same option and pulls the same way: nobody
    answers "eleven minutes" with somebody else's rents."""
    library = ArgumentLibrary(campaign.scenario, InfluenceModel(campaign.scenario))
    more = 0
    for talk in social_report.talks(campaign):
        if not talk.matter:
            continue
        point = library[talk.matter]
        for turn in talk.turns:
            if turn["move"] == "add":
                more += 1
                own = library[turn["argument"]]
                assert (own.option, own.sign) == (point.option, point.sign)
    assert more


def _spoken(campaign):
    """(the talk, the line before, a line) for everything said out loud, each
    line as (its turn, its words, its speaker)."""
    people = {a.agent_id: a for a in social_report.residents(campaign)}
    for talk in social_report.talks(campaign):
        lines = [x.partition(": ")[2] for x in talk.dialogue.split("\n")]
        said = [
            (turn, text, people[turn["by"]])
            for turn, text in zip(talk.turns, lines, strict=True)
            if text
        ]
        for before, now in zip([None, *said], said, strict=False):
            yield talk, before, now


def _neighbor(agent) -> bool:
    return agent.definition.tier != "voice"


def _filled(pools, names) -> set[str]:
    """The lines as they come out, whoever is spoken to."""
    return {
        typeset(line.replace("{first}", name)) for pool in pools for line in pool for name in names
    }


def test_small_talk_gets_an_answer_to_that_small_talk(campaign):
    names = {spoken_name(a.definition.name) for a in social_report.residents(campaign)}
    answered = 0
    for _, before, (_, text, who) in _spoken(campaign):
        if before is None or before[0]["move"] != "small_talk" or not _neighbor(who):
            continue
        said = before[1]
        usual = remarks.COMING_BACK["asked" if said.endswith("?") else "said"]
        assert text in _filled([remarks.coming_back(said) or usual], names), f"{said} / {text}"
        answered += 1
    assert answered


@pytest.mark.parametrize(
    ("said", "cue"),
    [("I buried my wife that winter.", "heavy"), ("Does anybody know what it costs?", "asked")],
)
def test_agreeing_depends_on_what_was_just_said(scenario, said, cue):
    """Nobody is clever about a funeral, and nobody says "That's it exactly" to
    a question."""
    stage = Stage(scenario, scenario.town_ids[0])
    one, *others = stage.people
    for n, other in enumerate(others):
        talk = _talking(stage, one, other)
        talk.lines.append(Spoken(0, one.agent_id, "raise", None, said, 0))
        text = stage.ctx.words.line(Turn(other.agent_id, "agree", one.agent_id), n + 1, talk)
        if _neighbor(other):
            assert text in _filled([grammar.MOVES["agree"].instead[cue]], [""]), text
        elif cue == "heavy":
            assert text in map(typeset, other.definition.says.moves["concede"]), text


def test_what_people_quote_was_said_to_them(campaign):
    """Coming back to an earlier talk, people use the words that were said in
    it, and never the name the scenario has for the argument."""
    labels = {
        typeset(row["short"]).rstrip(".?!")
        for data in campaign.scenario.options_data.values()
        for row in data["arguments"]
    }
    quoted = 0
    for talk, _, (turn, text, who) in _spoken(campaign):
        if turn["move"] not in ("ask_for_help", "come_back", "own_up"):
            continue
        before = [
            c.dialogue.replace("“", "‘").replace("”", "’")
            for c in who.conversations
            if c.round_number < talk.round_number
        ]
        for words in re.findall(r"“([^”]+)”", text):
            quoted += 1
            assert any(words.rstrip(".") in dialogue for dialogue in before), words
            assert words.rstrip(".?!") not in labels, words
    assert quoted > 10


def test_a_follow_up_is_about_what_comes_next(campaign):
    """ "Go on" will do, but most people ask about the thing itself."""
    asks = {
        typeset(line)
        for data in campaign.scenario.options_data.values()
        for row in data["arguments"]
        for line in row.get("ask") or []
    }
    followed = [
        text in asks for _, _, (turn, text, _) in _spoken(campaign) if turn["move"] == "ask"
    ]
    assert sum(followed) > len(followed) / 4


def test_a_town_does_not_tell_the_same_story_twice_in_an_hour(campaign):
    said, again = {}, 0
    for talk in social_report.talks(campaign):
        lines = [x.partition(": ")[2] for x in talk.dialogue.split("\n")]
        for turn, line in zip(talk.turns, lines, strict=True):
            point = line[turn["lead"] :]
            if not turn["argument"] or not point:
                continue
            heard = said.setdefault((talk.town, talk.round_number), set())
            again += point in heard
            heard.add(point)
    assert again / sum(map(len, said.values())) < 0.02


def test_a_reason_quotes_what_was_said_not_what_came_before_it(played):
    """The words cited for a change of mind are words from that talk, without
    the "Here's how I see it"."""
    quoted = 0
    for person in played.people:
        for entry in person.beliefs.ledger:
            if entry.kind != "conversation" or entry.how not in ("told", "overheard"):
                continue
            words = heard(person, entry)
            talk = next(c for c in person.conversations if entry.ref == f"conv:{c.id}")
            if not words:
                continue
            quoted += 1
            assert words.replace("‘", "“").replace("’", "”") in talk.dialogue.replace(
                "‘", "“"
            ).replace("’", "”")
            assert not grammar.openers().match(words), words
    assert quoted > 30
