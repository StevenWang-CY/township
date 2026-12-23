"""
What happened, told when a run is over.

A short account made only of what the record holds: what was asked, whose mind
changed and who said the thing that did it, who heard the other side and
stayed, who fell out and made up, and the count. It says nothing about what
any of it means outside the towns on screen.

A real provider is handed the same facts and asked, once, to write them up.
The mock, a failed call, or an answer too thin to be a story gets the plain
account below, which needs nobody.
"""

from __future__ import annotations

import logging
import re
from collections import Counter
from dataclasses import dataclass, field
from datetime import date

from backend.community import grammar
from backend.community.typeset import typeset
from backend.core.names import full_name, known_as
from backend.core.numbers import in_words
from backend.core.places import place_phrase

from . import constants as C

logger = logging.getLogger(__name__)

RECAP_MAX_TOKENS = 800
# A real account of a run cannot be shorter than this.
_MIN_ACCEPTABLE_CHARS = 400
#: What a neighbor says before getting to the point is no part of the point.
_OPENERS = re.compile(rf"^{grammar.openers().pattern}")
_NUMBERS = ("no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten")


# ── Saying things ──────────────────────────────────────────────────────────


def _count(n: int) -> str:
    return _NUMBERS[n] if n < len(_NUMBERS) else str(n)


def _opening_count(n: int) -> str:
    """The same at the start of a sentence, where a figure has no capital."""
    return in_words(n).capitalize() if n else "None"


def _asked(question: str) -> str:
    """The question without the list of choices it may end with, which the rest
    of the account names anyway."""
    asked, dash, _choices = question.partition(" — ")
    return f"{asked}?" if dash else question


def _several(n: int, one: str, many: str | None = None) -> str:
    return f"{_count(n)} {one if n == 1 else many or one + 's'}"


def _and(items: list[str]) -> str:
    if len(items) < 3:
        return " and ".join(items)
    return f"{', '.join(items[:-1])} and {items[-1]}"


def _day(iso: str | None) -> str:
    """ "April 3", or nothing when the plan has no calendar."""
    if not iso:
        return ""
    day = date.fromisoformat(iso)
    return f"{day:%B} {day.day}"


def _sentence(text: str) -> str:
    text = text[:1].upper() + text[1:]
    return text if text[-1:] in ".!?”" else f"{text}."


def _quote(text: str) -> str:
    """Someone's exact words; a quotation inside them drops to single marks."""
    return f"“{text.replace('“', '‘').replace('”', '’')}”"


# ── What the record holds ──────────────────────────────────────────────────


@dataclass
class Story:
    """The facts, each one already a sentence."""

    opening: str
    began: str = ""
    changed: list[str] = field(default_factory=list)
    lived: list[str] = field(default_factory=list)
    count: list[str] = field(default_factory=list)
    #: When the vote was, or was to be.
    when: str = ""
    headline: str = ""


class _Record:
    """One run's events, looked up the ways a storyteller needs."""

    def __init__(self, scenario, district, events: list[dict]) -> None:
        self.scenario, self.district = scenario, district
        by_type: dict[str, list[dict]] = {}
        for event in events:
            by_type.setdefault(event.get("type", ""), []).append(event)
        self.of = lambda kind: by_type.get(kind, [])
        self.dates = {e.get("round"): e.get("date") for e in self.of("round_started")}
        self.talks = {
            e["conversation"]["id"]: e["conversation"] for e in self.of("conversation_started")
        }
        self.names = {
            person["id"]: full_name(person["name"])
            for e in self.of("simulation_started")
            for person in e.get("agents", [])
        }
        self.voices = {
            person["id"]
            for e in self.of("simulation_started")
            for person in e.get("agents", [])
            if person.get("tier") == "voice"
        }
        #: Every reason there is: the option it speaks of, and whether against it.
        self.arguments = {
            f"{option}.{row['id']}": (option, bool(row.get("against")))
            for option, data in scenario.options_data.items()
            for row in data.get("arguments") or []
        }
        #: Where everybody ended, and who of those who cannot vote was asked.
        self.ended = {
            e["agent_id"]: e["new_opinion"]["candidate"] for e in self.of("opinion_changed")
        }
        self.asked = {i for e in self.of("round_ended") for i in e.get("would_have_chosen") or {}}
        self.vote = self._how_far_the_vote_got()

    def _how_far_the_vote_got(self) -> str | None:
        """ "over", "open", or None when nobody had voted."""
        election = self.district.election or {}
        if election.get("mode") != "ballots":
            return None
        if self.of("election_result"):
            return "over"
        if len(self.of("ballot_cast")) >= election["district"]["eligible"]:
            return "over"
        # Some may never have been reached. It is over all the same once a beat
        # has been played that takes everybody who is left.
        played = {e.get("round") for e in self.of("round_ended")}
        for beat in (b for e in self.of("simulation_started") for b in e.get("plan") or []):
            phases = beat.get("phases") or []
            last_call = "vote" in phases and beat.get("beat") not in C.VOTE_SHARES
            if beat.get("round") in played and (last_call or "decide" in phases):
                return "over"
        return "open"

    def ahead(self, tally: dict[str, int]) -> list[str]:
        """The option with the most, by name, or all of them that are level."""
        options = self.scenario.option_ids
        most = max(tally.get(o, 0) for o in options)
        return [self.label(o) for o in options if most and tally.get(o, 0) == most]

    def label(self, stance: str | None) -> str:
        return self.scenario.option_label.get(stance or "", "nobody")

    def called(self, agent_id: str | None) -> str:
        return known_as(self.names.get(agent_id or "", ""))

    def on(self, round_num: int | None) -> str:
        day = _day(self.dates.get(round_num))
        return f" on {day}" if day else ""

    def towns(self) -> list[str]:
        return [
            self.scenario.towns[t]["name"]
            for t in self.district.by_town
            if t in self.scenario.towns
        ]

    def said(
        self, by: str | None, argument_id: str | None, to: str, talk_id: str = ""
    ) -> tuple | None:
        """The exact line in which ``by`` last put this point where ``to`` could
        hear it, and the talk it was said in."""
        for speech in reversed(self.of("agent_speech")):
            talk = self.talks.get(speech.get("conversation_id") or "")
            if (
                talk
                and speech.get("agent_id") == by
                and speech.get("argument_id") == argument_id
                and to in talk["participants"]
                and talk_id in ("", talk["id"])
            ):
                return self.point(speech), talk
        return None

    def point(self, speech: dict) -> str:
        """The exact words of a point, from where it begins."""
        if speech["agent_id"] in self.voices:
            return speech["text"]
        return _OPENERS.sub("", speech["text"], count=1)

    def best_put(self, argument_id: str) -> tuple[str, str] | None:
        """Who first made this point and ended where it leads, and how: a
        written voice if one ever did. Not somebody who said it and then chose
        the other way."""
        option, against = self.arguments[argument_id]
        made = [
            s
            for s in self.of("agent_speech")
            if s.get("argument_id") == argument_id
            and (self.ended.get(s["agent_id"]) == option) != against
        ]
        made.sort(key=lambda s: s["agent_id"] not in self.voices)
        return (self.names.get(made[0]["agent_id"], ""), self.point(made[0])) if made else None


def _journeys(record: _Record) -> list[dict]:
    """Residents who ended somewhere other than where they began: those who
    crossed from one option to another first, and among them the ones somebody
    talked round, then the written voices. Those who let go of what they had
    are told of only when nobody came down anywhere new."""
    undecided = record.scenario.undecided_id
    first: dict[str, str] = {}
    last: dict[str, dict] = {}
    turned: dict[str, dict] = {}
    for event in record.of("opinion_changed"):
        who, new = event["agent_id"], event["new_opinion"]["candidate"]
        if who not in first:
            old = event.get("old_opinion")
            first[who] = old["candidate"] if old else new
        elif new != last[who]["new_opinion"]["candidate"]:
            turned[who] = event
        last[who] = event
    rows = []
    for who, event in last.items():
        stance = event["new_opinion"]["candidate"]
        if who not in turned or stance == first[who]:
            continue
        causes = turned[who].get("influences") or []
        cause = next((c for c in causes if c.get("direction") != "away"), {})
        said = (
            record.said(
                cause.get("agent_id"),
                cause.get("argument_id"),
                who,
                str(cause.get("ref", "")).removeprefix("conv:"),
            )
            if cause.get("agent_id")
            else None
        )
        rows.append({"id": who, "from": first[who], "to": stance, "cause": cause, "said": said})
    return sorted(
        [row for row in rows if row["to"] != undecided] or rows,
        key=lambda r: (
            r["from"] == undecided,
            not r["said"],
            r["id"] not in record.voices,
            r["id"],
        ),
    )


def _journey(record: _Record, row: dict) -> str:
    """One resident's change of mind, with what did it."""
    name, first = record.names.get(row["id"], row["id"]), record.called(row["id"])
    began = (
        "had not decided when it began"
        if row["from"] == record.scenario.undecided_id
        else f"started out with {record.label(row['from'])}"
    )
    undecided = row["to"] == record.scenario.undecided_id
    ended = "undecided" if undecided else f"with {record.label(row['to'])}"
    text = f"{name} {began} and ended {ended}."
    if row["said"]:
        line, talk = row["said"]
        who = record.names.get(row["cause"]["agent_id"], "")
        heard = "" if row["id"] in talk["participants"][:2] else f" while {first} listened"
        where = f"{place_phrase(talk['location'])}{record.on(talk['round'])}"
        return f"{text} It was something {who} said {where}{heard}: {_quote(line)}"
    if row["cause"].get("kind") == "news" and row["cause"].get("note"):
        return f"{text} What did it was a headline: {_quote(_sentence(row['cause']['note']))}"
    return text


def _stood(record: _Record, told: set[str]) -> str | None:
    """Someone who heard the best of the other side and stayed. Not someone
    whose change of mind has just been told."""
    for event in sorted(
        record.of("opinion_changed"),
        key=lambda e: (
            e["agent_id"] not in record.voices,
            -int(e.get("round") or 0),
            e["agent_id"],
        ),
    ):
        against = event.get("held_against") or {}
        stance = event["new_opinion"]["candidate"]
        if event["agent_id"] in told or stance == record.scenario.undecided_id:
            continue
        if stance != record.ended[event["agent_id"]]:
            continue  # they stayed that evening, and not after it
        said = record.said(against.get("agent_id"), against.get("argument_id"), event["agent_id"])
        if against.get("argument_id") and said:
            who = record.names.get(against["agent_id"], "")
            return (
                f"{who} told {record.names.get(event['agent_id'], '')}, {_quote(said[0])} "
                f"{record.called(event['agent_id'])} stayed with {record.label(stance)}."
            )
    return None


def _made_up(record: _Record) -> str | None:
    """Two people who fell out and were seen together again."""
    ended = [
        e
        for e in record.of("conversation_ended")
        if (e.get("thread") or {}).get("kind") == "quarrel"
    ]
    fell_out = {
        e["thread"]["id"]: e["conversation_id"] for e in ended if e["thread"]["status"] == "open"
    }
    for event in ended:
        thread = event["thread"]
        if thread["status"] != "repaired" or thread["id"] not in fell_out:
            continue
        then, now = (
            record.talks.get(i) for i in (fell_out[thread["id"]], event["conversation_id"])
        )
        if not then or not now:
            continue
        pair = _and([record.called(i) for i in now["participants"][:2]])
        start, end = record.dates.get(then["round"]), record.dates.get(now["round"])
        if start and end:
            days = (date.fromisoformat(end) - date.fromisoformat(start)).days
            later = {0: "the same day", 1: "the next day"}.get(days, f"{_count(days)} days later")
        else:
            later = "before it was over"
        where = f"{place_phrase(then['location'])}{record.on(then['round'])}"
        return f"{pair} had words {where} and made up {later}."
    return None


def _gave_pause(record: _Record) -> str | None:
    """The last time a written voice was told something it had no answer to: as
    near as anybody came when nobody changed their mind."""
    lines = record.of("agent_speech")
    for point, reply in reversed(list(zip(lines, lines[1:], strict=False))):
        talk = record.talks.get(reply.get("conversation_id") or "")
        if (
            talk
            and reply.get("move") in ("grant", "no_answer")
            and reply["agent_id"] in record.voices
            and point.get("conversation_id") == talk["id"]
            and point["agent_id"] != reply["agent_id"]
        ):
            told, name = (
                record.names.get(point["agent_id"], ""),
                record.names.get(reply["agent_id"]),
            )
            where = f"{place_phrase(talk['location'])}{record.on(talk['round'])}"
            return (
                f"{told} told {name} {where}, {_quote(record.point(point))} "
                f"{record.called(reply['agent_id'])} said, {_quote(reply['text'])}"
            )
    return None


def _came_up(record: _Record) -> str:
    """What they talked about most, when one thing was."""
    about = Counter((talk.get("matter") or {}).get("issue_label") for talk in record.talks.values())
    about.pop(None, None)
    ranked = about.most_common(2)
    if not ranked or ranked[0][1] < 2 or (len(ranked) > 1 and ranked[0][1] == ranked[1][1]):
        return ""
    return f" {ranked[0][0]} came up most often."


def _travelled(record: _Record) -> str | None:
    """The reason the most residents gave for where they stood, as one of them
    put it."""
    reasons: dict[str, set[str]] = {}
    for event in record.of("opinion_changed"):
        for cause in event.get("influences") or []:
            if cause.get("argument_id") in record.arguments and cause.get("direction") != "away":
                reasons.setdefault(cause["argument_id"], set()).add(event["agent_id"])
    most = max(map(len, reasons.values()), default=0)
    given = [argument_id for argument_id, who in reasons.items() if len(who) == most]
    put = record.best_put(given[0]) if len(given) == 1 else None
    if most < 3 or put is None:
        return None
    who, line = put
    return (
        f"{_opening_count(most)} residents gave the same reason for where they stood, more than any "
        f"other. {who} put it this way: {_quote(line)}"
    )


def _tally(record: _Record, tally: dict[str, int]) -> str:
    """ "Mejia 7, Hathaway 5 and 6 undecided": votes, or where people stood."""
    options = sorted(record.scenario.option_ids, key=lambda option: -tally.get(option, 0))
    rows = [f"{record.label(option)} {tally[option]}" for option in options if tally.get(option)]
    unsure = tally.get(record.scenario.undecided_id)
    return _and([*rows, f"{unsure} undecided"] if unsure else rows)


def _town_by_town(record: _Record, rows: dict[str, str]) -> str:
    towns = record.scenario.towns
    return " ".join(f"{towns.get(t, {}).get('name', t)}: {row}." for t, row in rows.items() if row)


def _counted(record: _Record) -> list[str]:
    """The vote town by town, as far as it got, or where everyone stood if
    there was none."""
    if record.vote is None:
        towns = record.district.by_town.items()
        stood = {town: _tally(record, summary.opinion_distribution) for town, summary in towns}
        return [f"Where people stood when it stopped. {_town_by_town(record, stood)}"]
    whole = record.district.election["district"]
    votes = {
        town: (_tally(record, count["tally"]) if count["mode"] == "ballots" else "") or "no votes"
        for town, count in record.district.election["per_town"].items()
    }
    cast = round(whole["turnout"] * whole["eligible"])
    could = f"{_opening_count(cast)} of the {whole['eligible']} residents who could vote"
    if record.vote == "over":
        lines = [f"The count, town by town. {_town_by_town(record, votes)}", f"{could} did."]
    else:
        lines = [
            "The vote was still on when it stopped. The ballots so far, town by town. "
            f"{_town_by_town(record, votes)}",
            f"{could} had done so.",
        ]
    outside = whole.get("cannot_vote") or []
    return [*lines, _outside(record, outside)] if outside else lines


def _outside(record: _Record, rows: list[dict]) -> str:
    """The residents who could not vote, and what they would have done."""
    who = _and([full_name(row["name"]) for row in rows])
    text = f"{who} could not vote and {'is' if len(rows) == 1 else 'are'} in no count."
    # What somebody would have done is only on record once the day had asked them.
    rows = [row for row in rows if row["agent_id"] in record.asked]
    wishes = {row["would_have_chosen"] for row in rows}
    if len(rows) > 1 and len(wishes) == 1 and None not in wishes:
        everyone = "Both" if len(rows) == 2 else f"All {_count(len(rows))}"
        return f"{text} {everyone} would have chosen {record.label(wishes.pop())}."
    alike: dict[str | None, list[str]] = {}
    for row in rows:
        alike.setdefault(row["would_have_chosen"], []).append(known_as(row["name"]))
    wished = [
        f"{_and(names)} would have chosen {record.label(option)}."
        if option
        else f"{_and(names)} could not say."
        for option, names in alike.items()
    ]
    return " ".join([text, *wished])


def _headline(record: _Record) -> str:
    towns = record.towns()
    who = towns[0] if len(towns) == 1 else f"the {_count(len(towns))} towns"
    if record.vote == "open":
        still = "was" if len(towns) == 1 else "were"
        return f"In this run, {who} {still} still voting when it stopped"
    if record.vote == "over":
        whole = record.district.election["district"]
        ahead = record.ahead(whole["tally"])
        if not ahead:
            return f"In this run, nobody in {who} voted"
        if len(ahead) > 1:
            return f"In this run, {who} split evenly between {_and(ahead)}"
        return f"In this run, {who} chose {ahead[0]} by {_several(whole['margin'], 'vote')}"
    return f"In this run, {who} did not get to vote"


def gather(scenario, district, events: list[dict]) -> Story:
    record = _Record(scenario, district, events)
    day = date.fromisoformat(scenario.config.dates.decision_day)
    days = len({d for d in record.dates.values() if d})
    spent = f"spent {_several(days, 'day')}" if days > 1 else "spent the day"
    opening = (
        f"{_opening_count(district.total_agents)} residents of {_and(record.towns())} {spent} "
        f"on one question. {_asked(scenario.question)} "
        f"They {_talked(district.total_conversations)}.{_came_up(record)}"
    )
    journeys = _journeys(record)[:2]
    lived = (
        None if journeys else _gave_pause(record),
        _stood(record, {row["id"] for row in journeys}),
        _made_up(record),
        _travelled(record),
    )
    changed = [_journey(record, row) for row in journeys]
    return Story(
        opening=typeset(opening),
        began=typeset(_began(record)),
        changed=[typeset(line) for line in changed]
        or ["Nobody ended anywhere other than where they began."],
        lived=[typeset(_sentence(line)) for line in lived if line],
        count=[typeset(line) for line in _counted(record)],
        when=f"The vote was {'' if record.vote else 'to be '}on {day:%B} {day.day}, {day.year}.",
        headline=typeset(_headline(record)),
    )


def _talked(times: int) -> str:
    if times < 2:
        return "talked about it once" if times else "never got to talk about it"
    return f"talked about it {times} times"


def _began(record: _Record) -> str:
    seeds: dict[str, str] = {}
    for event in record.of("opinion_changed"):
        seeds.setdefault(event["agent_id"], event["new_opinion"]["candidate"])
    starts = Counter(seeds.values())
    undecided = starts.pop(record.scenario.undecided_id, 0)
    sides = [
        f"{_count(n)} {'stood ' if not i else ''}with {record.label(option)}"
        for i, (option, n) in enumerate(starts.most_common())
    ]
    if undecided:
        sides.append(f"{_count(undecided)} had not decided")
    return f"At the start {_and(sides)}." if sides else ""


# ── Two ways to tell it ────────────────────────────────────────────────────


def _plainly(scenario, story: Story) -> str:
    paragraphs = [
        f"# {story.headline}",
        f"{story.opening} {story.began}".strip(),
        *story.changed,
        *story.lived,
        " ".join([*story.count, story.when]),
    ]
    return "\n\n".join(p for p in paragraphs if p)


_CHRONICLER = (
    "You keep the diary of a small simulated district: invented residents, a made-up "
    "run. You write down what happened in plain, warm, specific words, the way a good "
    "local reporter would, and you never add anything that is not in your notes."
)


def _build_prompt(scenario, story: Story) -> str:
    notes = [story.opening, story.began, *story.changed, *story.lived, *story.count]
    listed = "\n".join(f"- {note}" for note in notes if note)
    return (
        f"{scenario.title}. Your notes on this run:\n\n{listed}\n\n"
        f"Write it up in 120 to 250 words, no longer than the notes can carry. First line: "
        f'"# {story.headline}". Then two to four short paragraphs in the past tense: what was '
        "asked, whose mind changed and what did it, who did not move, and how it ended.\n"
        "Use only what is in the notes: no places, scenes or feelings of your own, and never a "
        "word about the notes themselves or what they leave out. Say each thing once. Keep "
        "every quotation exactly as it is. Say nothing about the options or the people behind "
        "them beyond the words quoted here. These "
        "are simulated residents: never suggest that the count says anything about how "
        "real people will vote. No bullet points, no second headline."
    )


async def generate_recap(scenario, district_summary, events: list[dict], provider) -> str:
    """The run's account in markdown: one provider call, or the plain one.
    Never raises on provider trouble."""
    story = gather(scenario, district_summary, events)
    plain = _plainly(scenario, story)
    if getattr(provider, "provider_name", "") == "mock":
        return plain
    try:
        result = await provider.call_agent(
            system_prompt=_CHRONICLER,
            messages=[{"role": "user", "content": _build_prompt(scenario, story)}],
            tools=None,
            max_tokens=RECAP_MAX_TOKENS,
        )
        text = str(result.get("text") or "").strip()
    except Exception as e:
        logger.warning("Recap generation failed (%s); using the plain account", e)
        return plain
    if result.get("stop_reason") == "error" or len(text) < _MIN_ACCEPTABLE_CHARS:
        logger.warning("No usable recap from the provider (%s)", result.get("error") or len(text))
        return plain
    return text if text.startswith("#") else f"# {story.headline}\n\n{text}"


def recap_headline(recap_markdown: str) -> str:
    """First markdown heading of a recap, stripped for list views."""
    for line in (recap_markdown or "").splitlines():
        stripped = line.strip()
        if stripped.startswith("#"):
            return stripped.lstrip("#").strip()
        if stripped:
            return stripped[:120]
    return ""
