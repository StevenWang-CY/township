"""
What a model is told when it speaks for a resident.

The prompts describe a situation, not a debate: who is here and how you know
them, why you are talking, the one thing on the table, and what you do now.
The engine has already decided what the turn does; the model finds the words.
Nobody is told to defend a view (that makes models less consistent, not
more), and nobody is told about rounds.
"""

from __future__ import annotations

import re
from datetime import date

from backend.community import grammar, remarks
from backend.community.typeset import typeset
from backend.core.names import known_as, spoken_name
from backend.core.places import place_phrase
from backend.core.scenario import RoundSpec, Scenario
from backend.core.types import AgentState

from . import ties
from .exchange import Turn
from .persuasion import lot
from .words import Words

_KNOWN_PEOPLE = 6
_RECENT_MEMORIES = 10
_SAMPLES = 5

#: For a resident whose own story says so.
CANNOT_VOTE = (
    "You cannot vote in this. You have a view like anyone else, and you may say whom or "
    "what you would choose, but never say that you will vote or that you voted."
)

#: A resident is written by us; whoever is on the ballot may be a real person.
ONLY_WHAT_YOU_ARE_TOLD = (
    "About what is on the ballot, and anyone whose name is on it, all you know is written here. "
    "Say what you think of it, by all means, but never make up a vote, a bill, a quote, a promise "
    "or an event. Somebody who is for a thing has not voted for it, signed it or written it. "
    "Nobody running has written, called or talked to you. And where nothing is written you have "
    "not heard: never say that they dodge it, keep quiet about it or have no answer."
)

#: The lines a resident is shown are their voice, not their script.
NOT_A_SCRIPT = (
    "The lines you are shown are how you sound, not a script. Do not repeat them, and let a "
    "favorite phrase turn up once in a while, not every time you open your mouth."
)

#: The moments somebody talking with a resident may bring about, and what a
#: prompt calls each. The mock looks its answers up under these names.
MOMENTS = {
    "small_talk": "About nothing much",
    "sound_out": "Asking what somebody thinks",
    "agree": "Agreeing",
    "disagree": "Answering back",
    "hold": "Not budging",
    "wavering": "Not sure yet",
    "settled": "Sure of it",
    "listen": "Hearing something new",
    "stuck": "Stuck for an answer",
    "kind": "Letting somebody off the hook",
    "snap": "Losing patience",
    "storm_off": "Walking away from it",
    "accept": "When somebody says sorry",
    "part": "Saying goodbye",
}
#: The move whose phrases do for a neighbor at that moment.
_IN_THE_BOOK = {
    "sound_out": "sound_out",
    "agree": "agree",
    "disagree": "counter",
    "hold": "hold",
    "listen": "grant",
    "stuck": "no_answer",
    "kind": "leave_it",
    "snap": "snap",
    "storm_off": "walk_off",
    "accept": "accept",
    "part": "part",
}

#: What each move asks of the speaker. {to} {other} {who} {place} {claim} {goal}
MOVES = {
    "raise": "You bring this up with {to}, starting from your own life: {claim}",
    "carry": "You heard this in {place} and pass it on: {claim}",
    "wonder": "You are not sure what to think of this. Ask {to}: {claim}",
    "tell": "{to} asked you. Answer plainly, with this: {claim}",
    "tell_why": "{to} wants to know what changed your mind. It was {who}, and this: {claim}",
    "seek_out": "You came to find {to}. What you are after: {goal} Ask.",
    "ask_why": "You have heard that {to} changed their mind. Ask what did it. You are not here to argue.",
    "sound_out": "Ask {to} where they have come down on this, and why. You are not here to argue.",
    "ask": "You are listening and not convinced either way. Ask the one thing you would need to know.",
    "ask_for_help": "{other} said this to you and you had no answer: {claim} Ask {to} what they would say.",
    "add": "You agree with {to}, and you have something to add: {claim}",
    "agree": "You agree with {to} and have nothing to add. A few words will do.",
    "supply": "Give {to} an answer they can take away: {claim}",
    "counter": "You do not see it that way. Answer {to} with this: {claim}",
    "weigh": "You cannot really answer the point, and you grant it. Then say what weighs more with you: {claim}",
    "doubt": "You have not made up your mind, and this is what gives you pause: {claim}",
    "answer": "You have an answer to that: {claim}",
    "chime_in": "You have been listening. Cut in, once: {claim}",
    "come_back": "Last time you had no answer for {to}. Now you have one: {claim}",
    "hold": "You heard {to} out and you have not moved. Say so your own way, without a new argument.",
    "no_answer": "You have no good answer to this. Say so your own way. Do not change your mind out loud.",
    "leave_it": "{to} has no answer. Do not press.",
    "grant": "You are undecided, and that stayed with you. Say so. Do not announce a decision.",
    "take_note": "That was useful. Say so, briefly.",
    "own_up": "{to} was right about this, and you have come around to it: {claim} Tell them.",
    "be_kind": "{to} has just told you that you were right. Be gracious about it.",
    "snap": "You have had enough of {to}. One sharp sentence.",
    "walk_off": "You are leaving, in a temper. One short sentence.",
    "make_peace": "You were short with {to} the other day. Make peace. Do not mention the vote.",
    "accept": "{to} is making peace. Accept it your own way. Do not mention the vote.",
    "small_talk": "Say something to {to} that has nothing to do with the vote.",
    "part": "You are on your way. A few parting words to {to}.",
}


def when(spec: RoundSpec | None) -> str:
    """The moment in the town's own terms: "Tuesday, October 27, midday"."""
    if spec is None:
        return "today"
    if spec.date:
        day = date.fromisoformat(spec.date)
        named = f"{day:%A}, {day:%B} {day.day}"
        return f"{named}, {spec.beat}" if spec.beat else named
    hour, minute = spec.clock_tuple()
    return f"{(hour - 1) % 12 + 1}:{minute:02d} {'AM' if hour < 12 else 'PM'}"


def days_to_go(scenario: Scenario, spec: RoundSpec | None) -> str:
    if spec is None or not spec.date or scenario.campaign is None:
        return ""
    left = (
        date.fromisoformat(scenario.campaign.election_date) - date.fromisoformat(spec.date)
    ).days
    if left < 0:
        return "The vote is over."
    if left == 0:
        return "The vote is today."
    return f"The vote is {'tomorrow' if left == 1 else f'{left} days away'}."


def system_prompt(
    agent: AgentState,
    scenario: Scenario,
    names: dict[str, str],
    goal: str | None = None,
    order: list[str] | None = None,
) -> str:
    """The persona, what is being decided, where they live, who they know, what
    has happened to them lately and where they stand. ``order`` is the one this
    resident meets the options in."""
    definition = agent.definition
    parts = [
        definition.system_prompt,
        "\n\n--- CONTEXT ---\n" + scenario.context_block(),
        "\n\n--- WHAT IS KNOWN ---\n" + scenario.what_is_known(order),
    ]
    if not definition.can_vote:
        parts.append("\n" + CANNOT_VOTE)
    parts.append("\n\n--- YOUR TOWN ---\n" + _town_lines(agent, scenario))
    known = people_known(agent, names)
    if known:
        parts.append("\n\n--- PEOPLE YOU KNOW ---\n" + "\n".join(known))
    recent = agent.get_recent_memories(_RECENT_MEMORIES)
    if recent:
        parts.append("\n\n--- LATELY ---\n" + "\n".join(f"- {m}" for m in recent))
    opinion = agent.current_opinion
    if opinion:
        label = scenario.option_label.get(opinion.candidate, opinion.candidate)
        parts.append(
            f"\n\n--- WHERE YOU STAND ---\n{label}, about {opinion.confidence}% sure.\n"
            f"{opinion.reasoning}"
        )
        if opinion.dealbreaker:
            parts.append(f"What could change that: {opinion.dealbreaker}")
    if goal:
        parts.append(f"\n\n--- ON YOUR MIND ---\n{goal}")
    samples = _samples(agent)
    if samples:
        parts.append("\n\n--- HOW YOU TALK ---\n" + "\n".join(f"“{s}”" for s in samples))
    parts.append(
        "\n\n--- INSTRUCTIONS ---\n"
        "You are this person on an ordinary day, not a panelist. Speak in your own voice, from "
        "your own life and this town, and say only what you would say out loud to the person in "
        "front of you. If you are torn, be torn. Do not recite positions, do not summarize the "
        "conversation, and never mention rounds, turns or a simulation.\n"
        f"{NOT_A_SCRIPT}\n{ONLY_WHAT_YOU_ARE_TOLD}"
    )
    return "\n".join(parts)


def _town_lines(agent: AgentState, scenario: Scenario) -> str:
    home = scenario.towns.get(agent.definition.town, {}) or {}
    bits = [f"You live in {home.get('name') or agent.definition.town}"]
    population = (home.get("demographics") or {}).get("population")
    if population:
        bits.append(f"population about {int(population):,}")
    character = home.get("character") or home.get("description")
    if character:
        bits.append(str(character).rstrip("."))
    host = agent.current_town
    if host and host != agent.definition.town:
        name = (scenario.towns.get(host, {}) or {}).get("name") or host
        bits.append(
            f"Today you are in {name}. The people around you live there, "
            "and what you hear there you carry home"
        )
    return ". ".join(bits) + "."


def people_known(agent: AgentState, names: dict[str, str]) -> list[str]:
    """Who the persona file says they know, and how."""
    rows = []
    for r in [r for r in agent.definition.relationships if r.get("agent")][:_KNOWN_PEOPLE]:
        who = names.get(str(r["agent"]), str(r["agent"]))
        rows.append(f"- {who} ({r.get('type', 'acquaintance')}): {r.get('context', '')}")
    return rows


def _samples(agent: AgentState) -> list[str]:
    """A few lines the author wrote for them, so the model hears the voice.
    Other ones after every talk: shown the same few each time, a model makes a
    habit of them."""
    says, turn = agent.definition.says, len(agent.conversations)

    def in_turn(rows: list[list[str]], count: int) -> list[str]:
        lines = [typeset(row[turn % len(row)]) for row in rows]
        first = turn % len(lines) if lines else 0
        return [x for x in lines[first:] + lines[:first] if "{" not in x][:count]

    ways = [says.moves[k] for k in ("hold", "listen", "stuck", "small_talk") if k in says.moves]
    return in_turn(list(says.arguments.values()), _SAMPLES - 2) + in_turn(ways, 2) or [
        typeset(x) for x in agent.definition.idle_thoughts[:3]
    ]


def what_they_say(agent: AgentState, scenario: Scenario, limit: int) -> list[str]:
    """Lines of theirs and what each is about, for a talk that may go anywhere:
    the ones their author wrote or, for a neighbor, the scenario's words for the
    reasons they hold most firmly for where they stand."""
    reasons = {
        f"{option}.{row['id']}": row
        for option, data in scenario.options_data.items()
        for row in data.get("arguments") or []
    }
    lines = dict(agent.definition.says.arguments)
    if not lines:
        opinion = agent.current_opinion
        stance = opinion.candidate if opinion else agent.definition.initial_lean
        # Reasons held alike come in an order of their own, not the options'.
        held = [
            (-row.strength, lot(agent.agent_id, i), i)
            for i, row in agent.arguments.items()
            if i in reasons
            and (
                stance == scenario.undecided_id
                or (i.partition(".")[0] == stance) != bool(reasons[i].get("against"))
            )
        ]
        ours = [
            i for i in reasons if i.partition(".")[0] == stance and not reasons[i].get("against")
        ]
        lines = {i: reasons[i]["say"][:1] for i in [i for *_, i in sorted(held)] or ours}
    labels = {issue.id: issue.label for issue in scenario.issues}

    def about(i: str) -> str:
        option = i.partition(".")[0]
        on = scenario.option_label.get(option, option)
        return f"{labels.get(reasons[i]['issue'], 'This')} ({on}: {reasons[i]['short']})"

    rows = [
        (n, f"{about(i)}: “{typeset(line)}”")
        for i, said in lines.items()
        if i in reasons
        for n, line in enumerate(said)
    ]
    # One on each subject first, then other ways of putting the same things.
    return [row for _, row in sorted(rows, key=lambda r: r[0])][:limit] or [
        f"“{thought}”" for thought in _samples(agent)
    ]


def how_they_talk(agent: AgentState, undecided: bool, limit: int) -> list[str]:
    """How they sound at the moments a visitor may bring about: in their own
    lines, or for a neighbor in the phrase book's. One row to a moment."""
    says = agent.definition.says.moves
    neighbor = agent.definition.tier != "voice"
    rows = []
    for moment, name in MOMENTS.items():
        if moment == ("settled" if undecided else "wavering"):
            continue
        lines = _from_the_book(agent, moment) if neighbor else says.get(moment, [])
        lines = [f"“{typeset(x)}”" for x in lines if "{" not in x][:limit]
        if lines:
            rows.append(f"{name}: {' '.join(lines)}")
    return rows


def _from_the_book(agent: AgentState, moment: str) -> list[str]:
    if moment == "wavering":
        return list(remarks.NOT_YET)
    if moment == "small_talk":
        # A visitor does not have their ladder.
        work = [line for line, _ in remarks.about_work(agent.definition.occupation)]
        usual = [x for x, _ in remarks.SMALL_TALK["any"] if not re.search(r"\b[Yy]our?\b", x)]
        return [*work, *sorted(usual, key=lambda line: lot(agent.agent_id, line))]
    move = grammar.MOVES.get(_IN_THE_BOOK.get(moment, ""))
    if move is None:
        return []
    return [*move.also.get(Words.manner(agent.agent_id), ()), *(move.lines or move.leads)]


# ── Messages ───────────────────────────────────────────────────────────────


def seed_message(scenario: Scenario, briefing: str) -> str:
    return (
        f"Your community has something to decide: {scenario.question}\n\n"
        f"What is known so far:\n\n{briefing}\n\n"
        "Given your life and what you care about, where do you start from? "
        "It is fine not to have decided. Use the FormOpinion tool."
    )


def turn_message(
    turn: Turn,
    speaker: AgentState,
    people: list[AgentState],
    *,
    moment: str,
    to_go: str,
    place: str,
    why: str,
    so_far: list[str],
    names: dict[str, str],
    other: str,
    away: str,
    goal: str,
) -> str:
    """Who is here, why you are talking, what is on the table, what you do now."""
    present = []
    for p in people:
        if p is speaker:
            continue
        rel = ties.declared(speaker, p)
        tie = f"; {rel.get('type')}: {rel.get('context')}" if rel else ""
        present.append(f"- {p.definition.name}, {p.definition.occupation}{tie}")
    argument = turn.argument or turn.about
    to = spoken_name(names.get(turn.to or "", "them"))
    now = MOVES[turn.move].format(
        to=to,
        other=other or "Someone",
        who=known_as(names.get(turn.credit or "", "someone you know")),
        place=away or "the next town",
        claim=argument.claim if argument else "",
        goal=goal,
    )
    here = " ".join(filter(None, [f"{moment}.", to_go, f"You are {place_phrase(place)}."]))
    lines = [here, "", "With you:", *present, "", why]
    if so_far:
        lines += ["", "So far:", *so_far]
    lines += [
        "",
        f"What you do now: {now}",
        "",
        *(["That is the point, not the wording. Put it your own way.", ""] if argument else []),
        "One or two sentences, the way you would say it to their face, under 45 words. "
        + ("No greeting, and no repeating what was just said back to them. " if so_far else "")
        + "At most one number, and only one you know by heart. Use the Discuss tool.",
    ]
    return "\n".join(lines)


def news_message(scenario: Scenario, headline: str, description: str, moment: str) -> str:
    return (
        f"{moment}. This has reached you:\n\n“{headline}”\n{description}\n\n"
        "What do you say about it to whoever is standing next to you? A sentence or two. They have "
        "seen the headline, so do not read it to them, and add no facts of your own. "
        "Use the ReactToNews tool."
    )


def readout_message(
    scenario: Scenario,
    digest: str,
    *,
    moment: str,
    to_go: str,
    reflect: bool,
    choices: list[str],
    current: str,
) -> str:
    """``choices`` are the stances the resident's own reasons have brought
    within reach. When only the present one is, the question changes: not
    where they stand, but why what they heard has not moved them."""
    opening = "It is Sunday evening, and the week is behind you." if reflect else f"{moment}."
    label = scenario.option_label
    if len(choices) == 1:
        ask = (
            f"You are where you were: {label.get(current, current)}. Say why the strongest thing "
            "you heard has not moved you, or what it would take."
        )
    else:
        near = ", ".join(label.get(c, c) for c in choices)
        ask = (
            f"The question is still: {scenario.question} From where you stand, these are the "
            f"places you could honestly be tonight: {near}. Where are you, and why?"
        )
    return " ".join([opening, to_go]).strip() + f"\n\n{digest}\n\n{ask} Use the FormOpinion tool."
