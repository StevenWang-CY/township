"""
The argument library: every reason a scenario gives its residents, ready for
the engine to hand out, answer and count.

Authored ``arguments`` in ``options/<id>.json`` come first. An option without
any is given one per stated position (a case for it) and one per trade-off (a
case against it), so an older package still has something to argue about.

The library knows nothing about people. Who holds which argument, and what
hearing one does to them, is ``persuasion.py``.
"""

from __future__ import annotations

import re
from collections import defaultdict
from dataclasses import dataclass, field

from ..core.argument_spec import SHORT_MAX
from .constants import AGAINST_QUALITY
from .issues import slug

Cell = tuple[str, str, int]


@dataclass(frozen=True)
class Argument:
    id: str
    option: str  # the option it is about
    sign: int  # +1 a case for it, -1 a case against it
    issue: str
    kind: str
    short: str
    claim: str
    say: tuple[str, ...]
    ask: tuple[str, ...] = ()
    answers: dict[str, tuple[str, ...]] = field(default_factory=dict)
    quality: float = 0.5
    after_news: str | None = None
    only: frozenset[str] = frozenset()
    # Settles ties by what it is about, never by which option it belongs to.
    key: str = ""
    # What it is about in conversation: the issue, or something finer.
    subject: str = ""

    @property
    def cell(self) -> Cell:
        return (self.option, self.issue, self.sign)


def _first_words(text: str, limit: int = SHORT_MAX) -> str:
    """The start of a sentence, cut at a word, for text nobody shortened."""
    text = re.split(r"(?<=[.!?:;])\s", text.strip())[0].strip().rstrip(".:;,")
    if len(text) <= limit:
        return text
    return text[: limit - 1].rsplit(" ", 1)[0].rstrip(" ,;:") + "…"


def _sentence(text: str) -> str:
    text = text.strip()
    text = text[:1].upper() + text[1:]
    return text if text[-1:] in ".!?…" else text + "."


class ArgumentLibrary:
    def __init__(self, scenario, model) -> None:
        self.undecided_id: str = model.undecided_id
        self.all: dict[str, Argument] = {}
        self.cells: dict[Cell, list[str]] = defaultdict(list)
        self.authored: set[str] = set()
        for option_id in model.option_ids:
            data = scenario.options_data.get(option_id, {}) or {}
            stands = model.alignment[option_id]
            rows = data.get("arguments") or []
            if rows:
                self.authored.add(option_id)
                for row in rows:
                    self._add_authored(option_id, row, stands)
            else:
                self._add_from_positions(option_id, data, stands, model)
            if not any(a.option == option_id for a in self.all.values()):
                self._add_bare(option_id, scenario.option_label[option_id], model)
        # Without authored answers, fall back on what plainly speaks to what.
        self._linked = any(a.answers for a in self.all.values())

    # ── Building ─────────────────────────────────────────────────────────

    def _add(self, option: str, name: str, sign: int, issue: str, **rest) -> None:
        cell = self.cells[(option, issue, sign)]
        rest["subject"] = rest.get("subject") or issue
        argument = Argument(
            id=f"{option}.{name}",
            option=option,
            sign=sign,
            issue=issue,
            key=f"{issue}|{sign}|{len(cell)}",
            **rest,
        )
        self.all[argument.id] = argument
        cell.append(argument.id)

    @staticmethod
    def _quality(sign: int, stand: float) -> float:
        return 0.5 + 0.5 * max(0.0, stand) if sign > 0 else AGAINST_QUALITY

    def _add_authored(self, option: str, row: dict, stands: dict[str, float]) -> None:
        sign = -1 if row.get("against") else 1
        self._add(
            option,
            row["id"],
            sign,
            row["issue"],
            subject=row.get("subject"),
            kind=row.get("kind", "principle"),
            short=row["short"],
            claim=row["claim"],
            say=tuple(row["say"]),
            ask=tuple(row.get("ask") or ()),
            answers={ref: tuple(lines) for ref, lines in (row.get("answers") or {}).items()},
            quality=self._quality(sign, stands.get(row["issue"], 0.0)),
            after_news=row.get("after_news"),
            only=frozenset(row.get("only") or ()),
        )

    def _add_from_positions(self, option: str, data: dict, stands: dict, model) -> None:
        for position in data.get("positions", []) or []:
            text = position["stance"]
            issue = model.match_issue(position["issue"]) or model.match_issue(text)
            if not issue or stands.get(issue, 0.0) <= 0.0:
                continue
            name = slug(position["issue"])
            if f"{option}.{name}" in self.all:
                continue
            self._add(
                option,
                name,
                1,
                issue,
                kind="number" if re.search(r"\d", text) else "principle",
                short=_first_words(position["issue"]),
                claim=text,
                say=(_sentence(text),),
                quality=self._quality(1, stands.get(issue, 0.0)),
            )
        for n, text in enumerate(data.get("tradeoffs", []) or [], start=1):
            issue = model.match_issue(text)
            if issue:
                self._add(
                    option,
                    f"against-{n}",
                    -1,
                    issue,
                    kind="number" if re.search(r"\d", text) else "principle",
                    short=_first_words(text),
                    claim=text,
                    say=(_sentence(text),),
                    quality=self._quality(-1, 0.0),
                )

    def _add_bare(self, option: str, label: str, model) -> None:
        """An option nobody has written a word about still has supporters."""
        stands = model.alignment[option]
        issue = max(model.issue_ids, key=lambda i: stands.get(i, 0.0), default=None)
        if issue is not None:
            self._add(
                option,
                "case",
                1,
                issue,
                kind="principle",
                short=_first_words(f"The case for {label}"),
                claim=f"{label} is the better choice.",
                say=(f"I keep coming back to {label}.",),
                quality=self._quality(1, stands.get(issue, 0.0)),
            )

    # ── Asking ───────────────────────────────────────────────────────────

    def __getitem__(self, argument_id: str) -> Argument:
        return self.all[argument_id]

    def get(self, argument_id: str | None) -> Argument | None:
        return self.all.get(argument_id or "")

    def favours(self, argument: Argument, stance: str) -> bool:
        """Does this argument help someone who holds ``stance``? A case against a
        rival does."""
        return (argument.option == stance) == (argument.sign > 0)

    def meets(self, reply: Argument, argument: Argument) -> bool:
        """Does ``reply`` actually answer ``argument``? Where the author said so;
        without any authored answers, an attack on the very option it argues
        for, a defence of the option it attacks, or a rival's case on the issue."""
        if argument.id in reply.answers:
            return True
        if self._linked or reply.issue != argument.issue:
            return False
        if argument.sign > 0:
            return (reply.sign < 0) == (reply.option == argument.option)
        return reply.sign > 0 and reply.option == argument.option

    def answers_to(self, argument: Argument) -> list[Argument]:
        return [a for a in self.all.values() if a.id != argument.id and self.meets(a, argument)]


# ── Is the library fair? ───────────────────────────────────────────────────


def balance(library: ArgumentLibrary) -> dict[str, dict[str, int]]:
    """Per option: cases for it, cases against it, and how many of each nobody
    in the scenario can answer."""
    out: dict[str, dict[str, int]] = {}
    for option in sorted({a.option for a in library.all.values()}):
        mine = [a for a in library.all.values() if a.option == option]
        lonely = [a for a in mine if not library.answers_to(a)]
        out[option] = {
            "for": sum(a.sign > 0 for a in mine),
            "against": sum(a.sign < 0 for a in mine),
            "for, unanswerable": sum(a.sign > 0 for a in lonely),
            "against, unanswerable": sum(a.sign < 0 for a in lonely),
        }
    return out


def imbalances(library: ArgumentLibrary) -> list[str]:
    """Where one option has been given more to work with than another."""
    counts = balance(library)
    problems = []
    for what in next(iter(counts.values()), {}):
        row = {option: c[what] for option, c in counts.items()}
        if max(row.values()) - min(row.values()) > 1:
            told = ", ".join(f"{option} {n}" for option, n in row.items())
            problems.append(f"arguments {what}: {told}")
    return problems


def headline_push(scenario, plan) -> dict[str, float]:
    """The net push the authored headlines of a plan give each option, before
    anyone's own weights: what the calendar alone is asking the town to think."""
    push = dict.fromkeys(scenario.option_ids, 0.0)
    for spec in plan:
        for news_id in spec.news_ids:
            item = scenario.news_by_id.get(news_id)
            reach = len(item.towns) / len(scenario.towns) if item and item.towns else 1.0
            for effect in item.effects if item else []:
                push[effect.option] += effect.delta * reach
    return {option: round(value, 2) for option, value in push.items()}
