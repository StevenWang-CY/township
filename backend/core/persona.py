"""
A resident as their author wrote them: the persona file's frontmatter, their
own words, and the markdown body that becomes their system prompt.
"""

import re
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

_CLOCK_RE = re.compile(r"^([01]?\d|2[0-3]):[0-5]\d$")
_SLOT_RE = re.compile(r"\{(\w*)\}")

#: The moments a persona can have words of their own for (``says.moves``). Some
#: are said at more than one kind of moment, and a line has to fit them all.
#: ``seek`` is given {other}, who had them stuck, and {short}, what was said,
#: word for word and without its last full stop. {first}, whoever they are
#: speaking to, is filled in only where a line is always said to somebody.
VOICE_MOMENTS: dict[str, str] = {
    "agree": "hearing their own side said well; their own point may follow",
    "disagree": "a few words before answering back; their own point follows",
    "concede": "granting a point, or taking in something hard; sober, and more may follow",
    "hold": "staying where they are after hearing someone out",
    "stuck": "having no answer",
    "asked": "stopped and asked about news they have no words for, a prize or a funeral",
    "listen": "taking something in, not yet decided; it also answers small talk",
    "ask": "a question that fits after any argument, their own included",
    "curious": "asking someone what changed their mind",
    "sound_out": "asking someone where they stand",
    "seek": "telling a friend what {other} said that had them stuck, quoted as “{short}”",
    "return": "a few words on coming back with an answer; the answer follows",
    "own_up": "telling someone they were right",
    "kind": "letting someone off: they had no answer, or they just said “you were right”",
    "snap": "losing patience; it has to fit after any argument",
    "storm_off": "leaving in a temper",
    "mend": "walking over to make peace",
    "accept": "accepting it",
    "small_talk": "something that has nothing to do with the vote",
    "part": "taking their leave, at any hour of the day",
    "settled": "a thought, on having decided",
    "wavering": "not being sure, as a thought or out loud",
    "won": "the morning after, when it went their way",
    "lost": "the morning after, when it did not, or when they chose nobody",
    "outside": "on the day of the vote, for someone who cannot cast one",
}
_SLOTS = {"first", "other", "short"}
#: Also thought, or said to nobody in particular: there is no name to give.
_TO_NOBODY = {"agree", "asked", "concede", "settled", "wavering", "won", "lost"}


class ErrandLine(BaseModel):
    """How someone opens the errand one of their goals sends them on."""

    model_config = ConfigDict(extra="forbid")

    say: str
    # The argument it asks the other person to make, when there is one.
    about: str | None = None
    # Whom to find (a resident id), when the goal does not name them plainly.
    to: str | None = None


class PersonaLines(BaseModel):
    """What a persona says, in words written for them (frontmatter ``says``).

    The mock speaks these. A real model is shown a few at a time, other ones
    after every talk, as the way the resident sounds. Without them a voice
    falls back on its idle thoughts and the scenario's own argument lines,
    never on the neighbors' phrase book.
    """

    model_config = ConfigDict(extra="forbid")

    #: "<option>.<argument>" -> their way of making that point.
    arguments: dict[str, list[str]] = Field(default_factory=dict)
    moves: dict[str, list[str]] = Field(default_factory=dict)
    #: "round_<n>" -> how they open the errand that goal sends them on.
    errands: dict[str, ErrandLine] = Field(default_factory=dict)
    #: news id -> their first words about it.
    news: dict[str, str] = Field(default_factory=dict)

    @field_validator("errands", mode="before")
    @classmethod
    def _errand_as_a_line(cls, value: Any) -> Any:
        if not isinstance(value, dict):
            return value
        return {k: {"say": v} if isinstance(v, str) else v for k, v in value.items()}

    @model_validator(mode="after")
    def _speakable(self) -> "PersonaLines":
        unknown = sorted(set(self.moves) - set(VOICE_MOMENTS))
        if unknown:
            raise ValueError(f"unknown moments in says.moves: {unknown}")
        groups = {**self.arguments, **self.moves}
        groups.update({k: [v.say] for k, v in self.errands.items()})
        groups.update({k: [v] for k, v in self.news.items()})
        for key, lines in groups.items():
            if not lines or any(not line.strip() for line in lines):
                raise ValueError(f"says: {key!r} needs at least one line")
            if len({line.casefold() for line in lines}) != len(lines):
                raise ValueError(f"says: {key!r} repeats a line")
            for line in lines:
                if len(line) > 200:
                    raise ValueError(f"says: {key!r} has a line over 200 characters")
                slots = set(_SLOT_RE.findall(line))
                if strange := slots - _SLOTS:
                    raise ValueError(f"says: {key!r} uses unknown slots {sorted(strange)}")
                if key in _TO_NOBODY and "first" in slots:
                    raise ValueError(f"says: {key!r} may be said to nobody, so leave out {{first}}")
        return self


class AgentDefinition(BaseModel):
    """One resident: a persona file's frontmatter and body, or a generated neighbor."""

    model_config = ConfigDict(extra="forbid")

    name: str
    town: str
    description: str
    age: int = Field(ge=0, le=125)
    occupation: str
    household: str
    income_bracket: str
    language: str
    # Free-form so any scenario can define its own registrations / stances.
    # Scenario-level validation happens in backend/core/scenario.py and the
    # persona lint tests — not here.
    political_registration: str
    initial_lean: str
    top_concerns: list[str] = Field(min_length=1, max_length=20)
    # Voices need at least one tool; neighbors (tier "neighbor") carry none.
    tools: list[Literal["Discuss", "FormOpinion", "ReactToNews", "ClassifyInteraction"]] = Field(
        default_factory=list
    )
    # Optional per-resident pin. When omitted, the active provider's configured
    # default wins (for example OPENAI_MODEL or BEDROCK_MODEL_ID).
    model: str | None = None
    system_prompt: str  # The markdown body

    # ── Their day and their people (all OPTIONAL) ──
    # Where they are at each hour, and so whom they can meet.
    routine: list[dict] = Field(default_factory=list)
    # Each entry: {time: "08:00", location: "La Finca", activity: "Opens restaurant"}

    relationships: list[dict] = Field(default_factory=list)
    # Each entry: {agent: "tom-kowalski", type: "friend", strength: 0.7, context: "..."}

    # What goes through their head when nothing else is going on.
    idle_thoughts: list[str] = Field(default_factory=list)

    # What is on their mind, in order, each for its own stretch of the run.
    goals: dict[str, str] = Field(default_factory=dict)
    # e.g. {"round_0": "Learn what each candidate stands for.", ...}

    # ── Influence-model traits (all OPTIONAL; the engine derives defaults
    #    from registration and lean when a persona leaves them out) ──
    # How readily the resident moves toward an argument (0 = immovable).
    persuadability: float | None = Field(default=None, ge=0.0, le=1.0)
    # Pull toward the option that shares their political group.
    party_loyalty: float | None = Field(default=None, ge=0.0, le=1.0)
    # How much headlines land relative to conversations.
    media_diet: float | None = Field(default=None, ge=0.0, le=1.0)
    # Explicit issue weights (issue id → weight) override the top_concerns rank.
    issue_weights: dict[str, float] = Field(default_factory=dict)
    # Probability of turning out on decision day.
    turnout: float | None = Field(default=None, ge=0.0, le=1.0)
    # "voice" personas speak through the LLM; "neighbor" residents (generated
    # background population) live entirely in the influence model.
    tier: Literal["voice", "neighbor"] = "voice"
    # False for a resident whose own story says they cannot vote. They talk,
    # worry and change their mind like anyone; no ballot is ever cast for them.
    can_vote: bool = True
    # Their own words, for the moments a conversation asks for them.
    says: PersonaLines = Field(default_factory=PersonaLines)

    @model_validator(mode="after")
    def _voices_have_tools(self) -> "AgentDefinition":
        if self.tier == "voice" and not self.tools:
            raise ValueError("a voice persona needs at least one tool")
        return self

    @field_validator(
        "name",
        "town",
        "description",
        "occupation",
        "household",
        "income_bracket",
        "language",
        "political_registration",
        "initial_lean",
        "system_prompt",
    )
    @classmethod
    def _required_persona_text(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("persona text fields must not be empty")
        return value

    @field_validator("model")
    @classmethod
    def _optional_model_is_visible(cls, value: str | None) -> str | None:
        if value is None:
            return None
        value = value.strip()
        if not value:
            raise ValueError("persona model must not be blank")
        return value

    @field_validator("top_concerns", "idle_thoughts")
    @classmethod
    def _nonblank_string_lists(cls, values: list[str]) -> list[str]:
        cleaned = [value.strip() for value in values]
        if any(not value for value in cleaned):
            raise ValueError("persona concern/thought lists must contain non-empty strings")
        if len({value.casefold() for value in cleaned}) != len(cleaned):
            raise ValueError("persona concern/thought lists must not contain duplicates")
        return cleaned

    @field_validator("routine")
    @classmethod
    def _valid_routine(cls, values: list[dict]) -> list[dict]:
        if len(values) > 48:
            raise ValueError("persona routine may contain at most 48 entries")
        cleaned: list[dict] = []
        seen_times: set[str] = set()
        for entry in values:
            if not isinstance(entry, dict):
                raise ValueError("routine entries must be objects")
            time = entry.get("time")
            location = entry.get("location")
            activity = entry.get("activity")
            if not isinstance(time, str) or not _CLOCK_RE.fullmatch(time.strip()):
                raise ValueError("routine time must be HH:MM in 24-hour form")
            if not isinstance(location, str) or not location.strip():
                raise ValueError("routine location must be a non-empty string")
            if not isinstance(activity, str) or not activity.strip():
                raise ValueError("routine activity must be a non-empty string")
            time = time.strip()
            if time in seen_times:
                raise ValueError("routine entries must not repeat a time")
            seen_times.add(time)
            cleaned.append(
                {
                    **entry,
                    "time": time,
                    "location": location.strip(),
                    "activity": activity.strip(),
                }
            )
        return cleaned

    @field_validator("relationships")
    @classmethod
    def _valid_relationships(cls, values: list[dict]) -> list[dict]:
        if len(values) > 50:
            raise ValueError("persona relationships may contain at most 50 entries")
        cleaned: list[dict] = []
        targets: set[str] = set()
        for entry in values:
            if not isinstance(entry, dict):
                raise ValueError("relationship entries must be objects")
            target = entry.get("agent")
            relation_type = entry.get("type")
            context = entry.get("context")
            strength = entry.get("strength")
            if not isinstance(target, str) or not target.strip():
                raise ValueError("relationship agent must be a non-empty string")
            if not isinstance(relation_type, str) or not relation_type.strip():
                raise ValueError("relationship type must be a non-empty string")
            if not isinstance(context, str) or not context.strip():
                raise ValueError("relationship context must be a non-empty string")
            if (
                isinstance(strength, bool)
                or not isinstance(strength, (int, float))
                or not 0 <= strength <= 1
            ):
                raise ValueError("relationship strength must be numeric from 0 to 1")
            key = target.strip().casefold()
            if key in targets:
                raise ValueError("persona relationships must not repeat an agent")
            targets.add(key)
            cleaned.append(
                {
                    **entry,
                    "agent": target.strip(),
                    "type": relation_type.strip(),
                    "context": context.strip(),
                }
            )
        return cleaned

    @field_validator("goals")
    @classmethod
    def _valid_goals(cls, values: dict[str, str]) -> dict[str, str]:
        cleaned: dict[str, str] = {}
        for key, value in values.items():
            if not re.fullmatch(r"round_[0-9]+", key):
                raise ValueError("persona goal keys must use round_<number>")
            if not isinstance(value, str) or not value.strip():
                raise ValueError("persona goals must be non-empty strings")
            cleaned[key] = value.strip()
        return cleaned
