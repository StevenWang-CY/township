"""
What people say for themselves, outside a conversation: what a talk left them
with, why they stand where they stand, what they make of a headline, and what
went into the box.

The same rule as in ``words.py``: a written voice uses its own lines or the
exact words of whoever moved it; only neighbors speak from the phrase book.
"""

from __future__ import annotations

import random
import re

from backend.community import remarks
from backend.community.typeset import typeset
from backend.core.types import AgentState

from .arguments import Argument
from .persuasion import Persuasion
from .words import Talking, Words, gist, recall

#: A reason fits in a line or two.
_REASON = 200
#: A vote is explained in one breath.
_BREATH = 110
#: Somebody talking about their own life, and not a point anyone could repeat.
_THEIR_OWN = re.compile(r"\b(?:I|me|my|mine)\b")


def heard(agent: AgentState, cause) -> str:
    """What the person a change of mind cites actually said, without the few
    words in front of it, stopping at the end of a sentence."""
    if cause.agent_id is None or cause.argument_id is None:
        return ""
    there = [c for c in agent.conversations if f"conv:{c.id}" == cause.ref]
    return gist(recall(there, cause.argument_id, cause.agent_id) or "")


def _fillable(lines: tuple[str, ...], **slots: str) -> list[str]:
    """The lines whose every slot has something to go in it."""
    return [x for x in lines if all(slots.get(s) for s in re.findall(r"\{(\w+)\}", x))]


class Accounts:
    def __init__(self, scenario, mind: Persuasion, words: Words) -> None:
        self.scenario = scenario
        self.mind = mind
        self.words = words

    # ── What a talk left behind ──────────────────────────────────────────

    #: What stays with a voice, when something does: the words that did it. The
    #: rest goes without saying.
    _STAYS = {"moved", "softened", "question", "chewing"}

    def takeaway(
        self, person: AgentState, other: str, what: str, argument: Argument | None, talk: Talking
    ) -> str | None:
        rng = random.Random(f"{talk.id}|{person.agent_id}|takeaway")
        said = talk.words_of(other, argument.id) if argument else ""
        who = self.words.known(other)
        company = len(talk.people) > 2
        if person.definition.tier == "voice":
            if not said or what not in self._STAYS:
                return None
            return typeset(f"“{said}” That was {who}." if company else f"“{said}”")
        speaker = talk.people[other].definition
        slots = {"who": who, "said": said}
        if not said.endswith("?"):
            own = speaker.tier == "voice" and _THEIR_OWN.search(said)
            slots["story" if own else "point"] = said
        lines = _fillable(remarks.TAKEAWAYS.get(what, ()), **slots)
        if what == "held" and company:
            # In company, "we don’t agree" leaves out who.
            lines = [x for x in lines if "{who}" in x]
        if not lines:
            return None
        before = [text for c in person.conversations for text in c.key_takeaways.values()]

        def worn(line: str) -> float:
            part = max(re.split(r"\{\w+\}", line), key=len)
            here = sum(part in text for text in talk.kept)
            return 100 * here + sum(part in text for text in before) + rng.random()

        text = min(lines, key=worn)
        talk.kept.append(text)
        return typeset(text.format(**slots))

    # ── Why someone stands where they stand ──────────────────────────────

    def reason(self, agent: AgentState, stance: str, situation: str, cause, seed: str) -> str:
        """Why they hold ``stance`` now, in one or two sentences a neighbor could
        repeat, from the cause that goes with what has become of their view."""
        argument = self.mind.library.get(cause.argument_id) if cause else None
        said = heard(agent, cause) if argument is not None else ""
        if agent.definition.tier == "voice":
            return self._own_reason(agent, stance, situation, cause, said, seed)
        if said.endswith("?"):
            said = ""  # nobody was ever won over by a question, quoted on its own
        table = remarks.REASONS[situation]
        if cause is None or (cause.kind == "persona" and cause.ref != "persona:deadline"):
            lines = table["self"]
        elif cause.ref == "persona:deadline":
            lines = table.get("deadline", table["self"])
        elif cause.how == "no_answer" and said:
            lines = ("I never did find an answer for {who}. “{said}”",)
        elif argument is not None and cause.agent_id:
            lines = table["person"]
        elif cause.kind == "news":
            lines = table["news"]
        else:
            lines = table["event"]
        note = cause.note.rstrip(".") if cause else ""
        slots = {
            "who": self.words.known(cause.agent_id) if cause and cause.agent_id else "",
            "said": said,
            "headline": note,
            "event": note,
        }
        text = self._fresh(agent, _fillable(lines, **slots), f"{seed}|{agent.agent_id}|reason")
        return typeset(text.format(**slots))

    @staticmethod
    def _fresh(agent: AgentState, lines: list[str], seed: str) -> str:
        """One of these, and not one they gave as a reason lately, or when
        somebody last asked them about the news."""
        rng = random.Random(seed)
        given = [opinion.reasoning for opinion in agent.opinions]
        given += [m.text for m in agent.memory_records if m.kind == "god_view"]

        def worn(line: str) -> float:
            part = typeset(max(re.split(r"\{\w+\}", line), key=len))
            return sum(part in reason for reason in given) + rng.random()

        return min(lines, key=worn)

    #: What a voice would say to itself, by what has happened to its view.
    _OWN_WORD = {
        "settled": "settled",
        "switched": "settled",
        "wavering": "wavering",
        "closer": "wavering",
        "unsure": "wavering",
        "firmer": "agree",
        "shaken": "concede",
    }

    def _own_reason(
        self, agent: AgentState, stance: str, situation: str, cause, said: str, seed: str
    ) -> str:
        """The same for a voice: whose words they were, then their own."""
        word = self.thought(agent, self._OWN_WORD[situation], seed) or ""
        if cause is not None and cause.kind == "news":
            line = agent.definition.says.news.get(cause.ref.removeprefix("news:"))
            if line:
                return typeset(line)
        if said:
            theirs = f"“{said}” That was {self.words.known(cause.agent_id)}."
            whole = f"{theirs} {word}".strip()
            return typeset(whole if len(whole) <= _REASON else theirs)
        if stance == self.mind.undecided:
            return word or "I haven’t made up my mind."
        return self._best_line(agent, stance, seed) or word or "It’s where I’ve always been."

    def _best_line(self, agent: AgentState, stance: str, seed: str) -> str:
        """Their own way of putting the best case for ``stance``."""
        says = agent.definition.says.arguments
        best = self.mind.usable(
            agent, lambda a: a.id in says and self.mind.library.favours(a, stance), 0.0
        )
        lines = [line for argument in best[:2] for line in says[argument.id]]
        return typeset(self._fresh(agent, lines, f"{seed}|{agent.agent_id}|best")) if lines else ""

    def reasoning(self, agent: AgentState, reason: str, stance: str, seed: str) -> str:
        """A voice's fuller account: the reason, and what it comes back to."""
        more = "" if stance == self.mind.undecided else self._best_line(agent, stance, seed)
        return reason if not more or more in reason else f"{reason} {more}"

    def thought(self, agent: AgentState, moment: str, seed: str) -> str | None:
        """Something the persona has written down for a moment like this."""
        lines = agent.definition.says.moves.get(moment, [])
        if not lines:
            return None
        return typeset(self._fresh(agent, lines, f"{seed}|{agent.agent_id}|{moment}"))

    def first_view(self, agent: AgentState, undecided: bool, seed: str) -> str:
        """Where they start from, in their own words when they have them."""
        rng = random.Random(f"{seed}|{agent.agent_id}|first")
        voice = agent.definition.tier == "voice"
        if undecided:
            own = self.thought(agent, "wavering", seed) if voice else rng.choice(remarks.NOT_YET)
            return own or "I haven’t made up my mind."
        side = self.mind.stance(agent)
        best = self.mind.usable(agent, lambda a: a.option == side and a.sign > 0, 0.0)
        if not best:
            return "It’s where I’ve always been."
        return typeset(rng.choice(agent.definition.says.arguments.get(best[0].id) or best[0].say))

    # ── News, ballots, the morning after ─────────────────────────────────

    def on_news(
        self,
        agent: AgentState,
        news_id: str,
        item,
        impact: str,
        seed: str,
        *,
        asked: bool = False,
    ) -> str | None:
        """What they say about a headline, or None if they let it go by, which
        they may not when somebody has ``asked`` them."""
        rng = random.Random(f"{seed}|{agent.agent_id}|{news_id}|{item.headline}")
        voice = agent.definition.tier == "voice"
        written = agent.definition.says.news.get(news_id) if voice else None
        if written:
            return typeset(written)
        effects = getattr(item, "effects", []) or []
        told = f"{item.headline} {item.description or ''}"
        about = {e.issue for e in effects} or {self.mind.model.match_issue(told)}
        side = self.mind.stance(agent)
        torn = side == self.mind.undecided

        def fits(a: Argument) -> bool:
            """Stopped and asked, they speak to what they were asked about, and
            a voice that has not decided speaks from either side of it."""
            if a.issue not in about:
                return False
            says = f"{a.claim} {' '.join(a.say)}"
            if asked and not self.mind.model.same_subject(a.issue, told, says):
                return False
            return (torn and voice and asked) or self.mind.library.favours(a, side)

        points = self.mind.usable(agent, fits, 0.0)
        if voice:
            own = [x for a in points for x in agent.definition.says.arguments.get(a.id, [])]
            if own:
                return typeset(rng.choice(own))
            return self._soberly(agent, f"{seed}|{news_id}") if asked else None
        words = remarks.BAD_NEWS if any(e.delta < 0 for e in effects) else remarks.GOOD_NEWS
        words = remarks.ASKED_ABOUT_NEWS if asked else words
        if torn:
            words = {**words, **remarks.WHEN_TORN}
        first = rng.choice(words.get(impact, words["no_effect"]))
        if impact == "strengthens_current" and points and rng.random() < 0.6:
            return typeset(f"{first} {rng.choice(points[0].say)}")
        return first

    def _soberly(self, agent: AgentState, seed: str) -> str | None:
        """A voice stopped and asked about something it has no words for. It may
        be a prize or a funeral, so nobody jokes, or says it is good or bad.
        Without a line for that they take it in as they would something hard."""
        moves = agent.definition.says.moves
        lines = moves.get("asked") or moves.get("concede", [])
        said = [x for x in lines if not re.search(r"\b[Yy]ou\b", x)] or lines
        return typeset(self._fresh(agent, said, f"{seed}|{agent.agent_id}|asked")) if said else None

    @staticmethod
    def fared(agent: AgentState, winner: str | None) -> str:
        """won | lost | neither, for someone the morning after."""
        wanted = agent.ballot.option if agent.ballot else agent.would_have_chosen
        return "neither" if wanted is None else "won" if wanted == winner else "lost"

    def morning_after(self, agent: AgentState, winner: str | None, seed: str) -> str | None:
        how = self.fared(agent, winner)
        if agent.definition.tier == "voice":
            return self.thought(agent, how if how != "neither" else "lost", seed)
        return random.Random(f"{seed}|{agent.agent_id}|after").choice(remarks.AFTER[how])

    def ballot_reason(self, agent: AgentState, option: str | None, how: str, seed: str) -> str:
        rng = random.Random(f"{seed}|{agent.agent_id}|ballot")
        best = self.mind.usable(agent, lambda a: a.option == option and a.sign > 0, 0.0)
        sure = how in ("held", "stuck", "leaning")
        if agent.definition.tier == "voice":
            if how == "stayed_home":
                # The plain fact. The rest of these are other people's days.
                return typeset(remarks.BALLOTS[how][0])
            own = agent.definition.says.arguments.get(best[0].id, []) if best and sure else []
            line = typeset(rng.choice(own)) if own else ""
            line = line or self.thought(agent, "settled" if sure else "wavering", seed)
            if line:
                return line
        say = [x for x in best[0].say if len(x) <= _BREATH] if best else []
        slots = {
            "label": self.scenario.option_label.get(option or "", ""),
            "why": rng.choice(say) if say else "",
        }
        lines = _fillable(remarks.BALLOTS[how], **slots) or _fillable(
            remarks.BALLOTS["stuck"], **slots
        )
        return typeset(rng.choice(lines).format(**slots))
