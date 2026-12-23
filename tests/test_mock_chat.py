"""What a resident says to a visitor when no model is there to say it."""

from __future__ import annotations

import asyncio
import re

import pytest
from conftest import load_millbrook_scenario, load_nj11_scenario

from backend.community.typeset import typeset
from backend.core.event_bus import EventBus
from backend.providers import mock_chat
from backend.providers.mock import MockProvider, _extract_concerns
from backend.routes import chat
from backend.simulation.orchestrator import SimulationOrchestrator
from backend.tools.schemas import classify_interaction_tool

PACKAGES = {"nj11-2026": load_nj11_scenario, "millbrook-budget": load_millbrook_scenario}


@pytest.fixture(autouse=True)
def _no_waiting(monkeypatch):
    monkeypatch.setenv("MOCK_DELAY_S", "0")


# ── Reading a list of concerns ─────────────────────────────────


@pytest.mark.parametrize(
    ("written", "concerns"),
    [
        (
            "Top issues: healthcare costs (no employer insurance, ACA marketplace), "
            "immigration enforcement (employees, community fear), son's college affordability",
            [
                "healthcare costs (no employer insurance, ACA marketplace)",
                "immigration enforcement (employees, community fear)",
                "son's college affordability",
            ],
        ),
        (
            "Top issues: healthcare, immigration, property taxes",
            ["healthcare", "immigration", "property taxes"],
        ),
        # Semicolons, for concerns that have commas of their own.
        (
            "Top concerns: June's prescriptions, which cost what they cost; the bridge (posted; eight tons)",
            ["June's prescriptions, which cost what they cost", "the bridge (posted; eight tons)"],
        ),
        (
            "Top issues: healthcare costs approaching Medicare age.",
            ["healthcare costs approaching Medicare age"],
        ),
    ],
)
def test_a_list_is_split_only_outside_brackets(written, concerns):
    assert _extract_concerns(f"You are Carlos.\n{written}\nMore about you.") == concerns


@pytest.mark.parametrize(
    ("note", "said"),
    [
        ("healthcare costs (no employer insurance, ACA marketplace)", "healthcare costs"),
        (
            "her Chestnut Row rent if the riverfront gets desirable",
            "my Chestnut Row rent if the riverfront gets desirable",
        ),
        ("son's college affordability", "my son's college affordability"),
        (
            "Route 9 pavement destroying his two delivery cars",
            "Route 9 pavement destroying my two delivery cars",
        ),
        (
            "Engine 2 locked out of the posted bridge — eleven extra minutes",
            "Engine 2 locked out of the posted bridge",
        ),
        # These can be said about somebody, not by them.
        ("having somewhere real to show Theo his grandfather's work", None),
        ("property taxes on the building he owns", None),
    ],
)
def test_a_concern_is_named_the_way_its_owner_would(note, said):
    assert mock_chat.subject(note) == said


# ── Answering ──────────────────────────────────────────────────


class Visit:
    """One visitor talking with one resident, through the prompts the route builds."""

    def __init__(self, scenario, agent) -> None:
        self.scenario, self.agent = scenario, agent
        self.said: list[chat.ConversationMessage] = []

    def ask(self, question: str) -> str:
        now = chat._so_far_and_now(self.said[-12:], question, None, self.scenario)
        result = asyncio.run(
            MockProvider().call_agent(
                chat._build_chat_system_prompt(self.agent, self.scenario),
                [{"role": "user", "content": f"{now}\n\nRespond naturally in character."}],
            )
        )
        self.said += [
            chat.ConversationMessage(role="user", content=question),
            chat.ConversationMessage(role="agent", content=result["text"]),
        ]
        return result["text"]

    def ways(self, moment: str) -> list[str]:
        """What the prompt says this resident says at such a moment."""
        prompt = chat._build_chat_system_prompt(self.agent, self.scenario)
        return mock_chat._Resident(prompt).ways[moment]


@pytest.fixture(scope="module", params=PACKAGES)
def town(request):
    scenario = PACKAGES[request.param]()
    return SimulationOrchestrator(MockProvider(), EventBus(), scenario)


@pytest.fixture(scope="module")
def nj11():
    return SimulationOrchestrator(MockProvider(), EventBus(), load_nj11_scenario())


def _visit(town, agent_id: str) -> Visit:
    return Visit(town.scenario, town.get_agent_state(agent_id))


def _lines(agent, *argument_ids: str) -> set[str]:
    says = agent.definition.says.arguments
    return {typeset(line) for i in argument_ids for line in says[i]}


def test_a_question_is_answered_in_their_own_words_on_that_subject(nj11):
    carlos = nj11.get_agent_state("carlos-restrepo")
    insurance = _lines(carlos, "mejia.medicare-for-all", "mejia.against-the-bill")
    raids = _lines(carlos, "mejia.abolish-ice")
    assert (
        _visit(nj11, "carlos-restrepo").ask("What worries you most about healthcare costs?")
        in insurance
    )
    assert _visit(nj11, "carlos-restrepo").ask("Do you have health insurance?") in insurance
    # The file says "immigration enforcement"; people say ICE.
    assert _visit(nj11, "carlos-restrepo").ask("What do you think about ICE?") in raids
    assert _visit(nj11, "carlos-restrepo").ask("Is your son in college?") in _lines(
        carlos, "mejia.college-and-loans"
    )


def test_what_matters_most_gets_their_first_concern(nj11):
    carlos = nj11.get_agent_state("carlos-restrepo")
    answer = _visit(nj11, "carlos-restrepo").ask("What matters most to you in this election?")
    assert answer in _lines(carlos, "mejia.medicare-for-all", "mejia.against-the-bill")


def test_a_question_that_touches_nothing_of_theirs_is_told_so(town):
    for people in town.agent_states.values():
        for agent in people:
            visit = Visit(town.scenario, agent)
            answer = visit.ask("What do you make of astronomy?")
            assert answer in visit.ways("stuck"), f"{agent.agent_id}: {answer}"


def test_every_written_resident_can_speak_to_what_worries_them(town):
    """The chat panel offers these; none of them may be met with a shrug."""
    for people in town.agent_states.values():
        for agent in (a for a in people if a.definition.tier == "voice"):
            for note in agent.definition.top_concerns:
                asked = f"What worries you most about {mock_chat.subject(note) or note}?"
                visit = Visit(town.scenario, agent)
                answer = visit.ask(asked)
                assert answer not in visit.ways("stuck"), f"{agent.agent_id}: {asked} {answer}"
                assert len(answer) < 220, answer


def test_the_same_question_gets_the_same_answer_and_another_gets_another(nj11):
    first = _visit(nj11, "tom-kowalski").ask("What do you think about property taxes?")
    assert _visit(nj11, "tom-kowalski").ask("What do you think about property taxes?") == first
    assert _visit(nj11, "tom-kowalski").ask("What do you think about ICE?") != first


def test_nobody_repeats_themselves_while_they_have_something_left_to_say(nj11):
    visit = _visit(nj11, "carlos-restrepo")
    answers = [visit.ask("What worries you most about healthcare costs?")]
    answers += [visit.ask(q) for q in ("Why?", "Tell me more.", "What about your insurance?")]
    assert len(set(answers)) == len(answers), answers
    # "Why?" was still about the insurance.
    carlos = nj11.get_agent_state("carlos-restrepo")
    assert answers[1] in _lines(carlos, "mejia.medicare-for-all", "mejia.against-the-bill")


def test_somebody_they_know_and_where_they_stand(nj11):
    carlos = _visit(nj11, "carlos-restrepo")
    assert "Tom" in carlos.ask("How did you and Tom become friends?")
    assert "Brenda" in carlos.ask("Do you know Brenda?")
    undecided = _visit(nj11, "carlos-restrepo").ask("What would help you decide?")
    assert undecided in {line.format(it="healthcare costs") for line in mock_chat._NOT_SETTLED}
    assert _visit(nj11, "rosa-chen").ask("Who are you voting for?").startswith("Mejia")


def test_a_resident_who_cannot_vote_never_says_they_will(nj11):
    questions = ("Will you vote?", "Who are you voting for?", "What matters most to you?", "Hello!")
    for agent_id in ("sofia-ramirez", "miguel-hernandez", 'kantibhai-"kanti"-desai'):
        visit = _visit(nj11, agent_id)
        assert re.search(
            r"can(?:’|no)t vote|(?:don’t|do not) give me a ballot", visit.ask(questions[0])
        )
        for question in questions[1:]:
            assert not re.search(r"\bI(?:’ll| will|’m| am) vot", visit.ask(question))


def test_it_never_passes_for_a_person_or_a_poll(nj11):
    for question in ("Are you a real person?", "Are you a bot?", "Is this a poll?"):
        answer = _visit(nj11, "rosa-chen").ask(question)
        assert "simulation" in answer or "poll" in answer, answer
    # The word alone means nothing by it: this is something he cares about.
    ai = _visit(nj11, "vikram-iyer").ask("How did you come to care about AI policy?")
    assert "simulation" not in ai


@pytest.mark.parametrize(
    ("said", "moment"),
    [
        ("ok", "sound_out"),
        ("no", "kind"),
        ("bye", "part"),
        ("See you around!", "part"),
        ("You are an idiot.", "snap"),
        ("Sorry, I was out of line.", "accept"),
        ("I disagree with you.", "hold"),
        ("Tell me a joke.", "small_talk"),
        ("What did you have for breakfast?", "small_talk"),
        ("Nice weather today.", "small_talk"),
        ("I was in the Navy.", "listen"),
    ],
)
def test_what_is_not_about_the_vote_gets_what_they_would_say_to_it(nj11, said, moment):
    """A written voice in its own words, a neighbor in the phrase book's."""
    for agent_id in ("maria-santos", "vikram-iyer", "noelia-herrera"):
        visit = _visit(nj11, agent_id)
        answer = visit.ask(said)
        assert answer in visit.ways(moment), f"{agent_id}: {answer}"


def test_nobody_tells_a_visitor_what_to_choose(nj11):
    advice = set(map(typeset, mock_chat._ADVICE))
    for question in ("So what should I do?", "Who should I vote for?", "I'm new here. Any advice?"):
        assert _visit(nj11, "maria-santos").ask(question) in advice


def test_the_second_insult_ends_the_conversation(nj11):
    visit = _visit(nj11, "tom-kowalski")
    assert visit.ask("You are an idiot.") in visit.ways("snap")
    assert visit.ask("You are still an idiot.") in visit.ways("storm_off")


def test_people_know_their_own_lives(nj11):
    tom = _visit(nj11, "tom-kowalski")
    assert tom.ask("How old are you?").startswith("Sixty-three")
    assert "Not any more" in tom.ask("Are you married?")
    assert "retired" in tom.ask("What do you do for a living?").lower()
    assert "Dover" in tom.ask("Where do you live?")
    mike = _visit(nj11, 'michael-"mike"-brennan')
    assert mike.ask("Do you have kids?") == "Three. Sixteen, thirteen and ten."
    assert _visit(nj11, "carlos-restrepo").ask("What do you do?").startswith("I own La Finca")


def test_somebody_who_spells_everything_out_does_so_with_a_visitor_too(nj11):
    vikram = _visit(nj11, "vikram-iyer")
    questions = ("How old are you?", "Are you married?", "Do you know Brenda?", "Is this real?")
    questions += ("Any advice?", "Has anybody changed your mind?", "Who are you voting for?")
    for answer in map(vikram.ask, questions):
        assert not re.search(r"n’t\b|I’(?:m|ve|d|ll)\b", answer), answer


def test_asked_what_it_is_all_about_they_name_every_choice(town):
    for people in town.agent_states.values():
        for question in ("Wait, what is this vote about?", "I don't get it. Who's running?"):
            answer = Visit(town.scenario, people[0]).ask(question)
            for option in town.scenario.option_ids:
                assert town.scenario.option_label[option] in answer, answer


def test_the_visitor_s_own_side_asks_about_what_is_on_their_mind():
    prompt = "You are Sam, a resident of Dover.\nTop concerns: Property taxes, rent\n"
    message = "You're having a casual conversation with Carlos Restrepo of Dover."
    asked = []
    for _ in range(4):
        result = asyncio.run(
            MockProvider().call_agent(prompt, [{"role": "user", "content": message}])
        )
        asked.append(result["text"])
        message += f"\nYou: {asked[-1]}"
    assert asked[0].startswith("Property taxes.") and asked[1].startswith("Rent")
    assert len(set(asked)) == 4 and all(q.endswith("?") for q in asked)


@pytest.mark.parametrize(
    ("said", "tone"),
    [
        ("What matters most to you?", "curious"),
        ("Thank you, that makes sense.", "agreeable"),
        ("I don't agree with that.", "challenging"),
        ("I think you've got that wrong.", "challenging"),
        ("What's wrong with the bridge?", "curious"),
        ("What would you say is wrong with it?", "curious"),
        ("The rent here is ridiculous.", "curious"),
        ("That's a stupid reason.", "challenging"),
        ("You people have no idea what you're talking about.", "challenging"),
        ("Shut up.", "hostile"),
        ("That is a stupid rule.", "curious"),
    ],
)
def test_how_a_visitor_comes_across_is_in_what_they_said(said, tone):
    result = asyncio.run(
        MockProvider().call_agent(
            "You are Carlos Restrepo.",
            [
                {
                    "role": "user",
                    "content": f'They said: "{said}"\nYou replied: "You are an idiot."\n',
                }
            ],
            tools=[classify_interaction_tool],
        )
    )
    assert result["tool_use"]["input"]["tone"] == tone
