"""
Arguments as scenario data: the reasons people in a town actually give.

An option's JSON may carry an ``arguments`` list, each entry one reason for
the option (or, with ``against``, one reason not to choose it). The engine
moves people by these and nothing else in conversation, cites them when a
mind changes, and quotes their ``say`` lines, so everything a resident claims
out loud is somewhere an author wrote it down and a reviewer can check it.
"""

from __future__ import annotations

import re
from typing import Any, Literal, Self

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

SHORT_MAX = 32
LINE_MAX = 170
_SLUG_RE = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")


class ArgumentSpec(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: str
    issue: str
    # Finer than the issue, where one issue covers things nobody would mention
    # in the same breath. Defaults to the issue.
    subject: str | None = None
    # A story sticks a little better than a number, a number than a principle.
    kind: Literal["story", "number", "record", "principle"] = "principle"
    # A few words, capitalized: what a talk about it is called on the page.
    short: str
    # The plain statement: what is being claimed, for prompts and reviewers.
    claim: str
    # Ways anyone in town might say it. No line may assume who is speaking.
    say: list[str] = Field(min_length=1, max_length=8)
    # The same thing as a question, from someone who has not made up their mind.
    ask: list[str] = Field(default_factory=list, max_length=4)
    # True when this is a reason not to choose the option it sits under.
    against: bool = False
    # "<option>.<argument>" → lines that answer that argument directly (may be empty).
    answers: dict[str, list[str]] = Field(default_factory=dict)
    # Only sayable once this headline has landed.
    after_news: str | None = None
    # Only these residents ever raise it (others may still hear it).
    only: list[str] = Field(default_factory=list)
    # Where in this package the claim rests. Expected for real people.
    source: str | None = None

    @field_validator("id")
    @classmethod
    def _slug_id(cls, value: str) -> str:
        if not _SLUG_RE.fullmatch(value):
            raise ValueError("argument id must use lowercase letters, numbers and single hyphens")
        return value

    @field_validator("answers", mode="before")
    @classmethod
    def _answers_as_a_list(cls, value: Any) -> Any:
        """A bare list of ids is fine when no line was written for each."""
        return {ref: [] for ref in value} if isinstance(value, list) else value

    @field_validator("short", "claim")
    @classmethod
    def _visible(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("argument text must not be empty")
        return value

    @model_validator(mode="after")
    def _fits(self) -> Self:
        if len(self.short) > SHORT_MAX:
            raise ValueError(f"argument {self.id!r}: short is over {SHORT_MAX} characters")
        spoken = [*self.say, *self.ask, *(x for lines in self.answers.values() for x in lines)]
        for line in spoken:
            if not line.strip() or len(line) > LINE_MAX:
                raise ValueError(
                    f"argument {self.id!r}: every line needs 1 to {LINE_MAX} characters"
                )
        return self


def check_library(
    options: dict[str, dict],
    issue_ids: set[str],
    news_ids: set[str],
    agent_ids: set[str],
) -> None:
    """References that need the whole package: issues, answers, news, residents."""
    known: dict[str, dict] = {}
    for option_id, data in options.items():
        for spec in data.get("arguments", []) or []:
            key = f"{option_id}.{spec['id']}"
            if key in known:
                raise ValueError(f"duplicate argument id {key!r}")
            known[key] = spec
    for key, spec in known.items():
        if issue_ids and spec["issue"] not in issue_ids:
            raise ValueError(f"argument {key!r} is about unknown issue {spec['issue']!r}")
        strangers = [ref for ref in spec["answers"] if ref not in known or ref == key]
        if strangers:
            raise ValueError(f"argument {key!r} answers unknown arguments: {strangers}")
        if spec["after_news"] and spec["after_news"] not in news_ids:
            raise ValueError(f"argument {key!r} waits for unknown news {spec['after_news']!r}")
        unknown = [a for a in spec["only"] if a not in agent_ids]
        if unknown:
            raise ValueError(f"argument {key!r} belongs to unknown residents: {unknown}")


def check_lines(agents, argument_ids: set[str], news_ids: set[str], agent_ids: set[str]) -> None:
    """A persona's own lines must hang on arguments, goals, news and people that exist."""
    for definition in agents:
        says = definition.says
        for label, keys, known in (
            ("arguments", says.arguments, argument_ids),
            ("news", says.news, news_ids),
            ("errands", says.errands, set(definition.goals)),
        ):
            unknown = sorted(k for k in keys if k not in known)
            if unknown:
                raise ValueError(f"{definition.name!r}: says.{label} names unknown {unknown}")
        for goal, errand in says.errands.items():
            for ref, known in ((errand.about, argument_ids), (errand.to, agent_ids)):
                if ref and ref not in known:
                    raise ValueError(f"{definition.name!r}: errand {goal} names unknown {ref!r}")
