"""
Provider-neutral tool-use schemas for civic simulation tools.

These dicts follow the Anthropic SDK tool format for the `tools` parameter.

Two layers:

- **Static schemas** (`discuss_tool`, `form_opinion_tool`, ...): neutral raw
  shapes, importable with no scenario for provider/translation tests.
- **`build_tools(scenario)`**: a per-scenario registry where FormOpinion's
  `candidate` enum is the scenario's stance roster and descriptions are
  templated with the scenario's title/question. `get_tools(names, scenario)`
  is the call-site helper.

`ClassifyInteraction` is scenario-independent and always static.

What comes back is read with `read_answer`, field by field and by the same
schema: no provider promises that its model kept to it.
"""

import copy
import json
import math
import re


def _base_discuss(topic_phrase: str) -> dict:
    return {
        "name": "Discuss",
        "description": (
            f"Say your next line to the people in front of you, in a town that has {topic_phrase} "
            "coming up. Speak as yourself, out of your own life. Agree, disagree, ask, or change "
            "the subject, as you really would."
        ),
        "input_schema": {
            "type": "object",
            "properties": {
                "response": {
                    "type": "string",
                    "description": (
                        "What you say out loud, in your own voice: one or two sentences, "
                        "the way you would say it to their face."
                    ),
                },
                "topic": {
                    "type": "string",
                    "description": "What this is about, in a few words.",
                },
                "sentiment": {
                    "type": "string",
                    "enum": ["positive", "negative", "neutral"],
                    "description": "Your overall emotional tone in this response.",
                },
                "key_takeaway": {
                    "type": "string",
                    "description": "One short sentence: what stays with you from this.",
                },
                "gesture": {
                    "type": "string",
                    "enum": ["nod", "shake_head", "shrug", "laugh", "point", "none"],
                    "description": (
                        "Body-language gesture that accompanies this line. Optional — "
                        "pick the gesture that best fits the tone of your response."
                    ),
                },
            },
            "required": ["response", "topic", "sentiment", "key_takeaway"],
        },
    }


def make_form_opinion(stances: list[str], topic_phrase: str = "the question at hand") -> dict:
    """Build a FormOpinion tool whose `candidate` enum is the given stance roster."""
    return {
        "name": "FormOpinion",
        "description": (
            f"Crystallize your current stance on {topic_phrase}. "
            "Based on everything you know — the options and their positions, conversations you've had, "
            "news you've seen, and your own life circumstances — state where you currently stand "
            "and why. Be honest about your confidence level and what could change your mind."
        ),
        "input_schema": {
            "type": "object",
            "properties": {
                "candidate": {
                    "type": "string",
                    "enum": list(stances),
                    "description": "Which option you currently support or lean toward.",
                },
                "confidence": {
                    "type": "integer",
                    "minimum": 0,
                    "maximum": 100,
                    "description": (
                        "How confident you are in this choice (0-100). "
                        "0 = completely unsure, 100 = absolutely certain."
                    ),
                },
                "reasoning": {
                    "type": "string",
                    "description": (
                        "Two or three sentences, the way you would put it to yourself: what you "
                        "heard, what you have seen, what it would mean at home. Add no facts of "
                        "your own about anyone or anything on the ballot."
                    ),
                },
                "top_issues": {
                    "type": "array",
                    "items": {"type": "string"},
                    "description": "The 2-4 issues most important to your decision, ranked by priority.",
                },
                "dealbreaker": {
                    "type": "string",
                    "description": (
                        "One thing that could make you switch sides entirely. "
                        "Null if nothing would change your mind."
                    ),
                },
                "influences": {
                    "type": "array",
                    "maxItems": 6,
                    "description": (
                        "What actually moved you since your last reflection. Cite only the "
                        "bracketed ids from your recent experiences (conv:…, news:…, gossip:…, "
                        "persona:…). Leave empty if nothing moved you."
                    ),
                    "items": {
                        "type": "object",
                        "properties": {
                            "ref": {
                                "type": "string",
                                "description": "A bracketed id, e.g. conv:3f2a",
                            },
                            "direction": {
                                "type": "string",
                                "enum": ["toward", "away"],
                                "description": "Did it pull you toward your current stance, or away from your previous one?",
                            },
                            "weight": {
                                "type": "number",
                                "minimum": 0,
                                "maximum": 1,
                                "description": "How much it mattered, 0-1.",
                            },
                            "note": {
                                "type": "string",
                                "description": "One short clause on why (<= 120 chars).",
                            },
                        },
                        "required": ["ref", "direction", "weight"],
                    },
                },
                "reason": {
                    "type": "string",
                    "description": "One sentence (<= 160 chars) a neighbor could repeat: why you stand here now.",
                },
            },
            "required": ["candidate", "confidence", "reasoning", "top_issues"],
        },
    }


def _base_react_to_news(topic_phrase: str) -> dict:
    return {
        "name": "ReactToNews",
        "description": (
            f"Say what you make of a piece of news, in a town that has {topic_phrase} coming up. "
            "Speak as yourself, out of your own life, to whoever is standing next to you."
        ),
        "input_schema": {
            "type": "object",
            "properties": {
                "emotional_response": {
                    "type": "string",
                    "enum": ["angry", "hopeful", "anxious", "indifferent", "confused"],
                    "description": "Your primary emotional reaction to this news.",
                },
                "impact_on_vote": {
                    "type": "string",
                    "enum": [
                        "strengthens_current",
                        "weakens_current",
                        "changes_mind",
                        "no_effect",
                    ],
                    "description": "How this news affects your current position.",
                },
                "reasoning": {
                    "type": "string",
                    "description": (
                        "What you say about it out loud, in your own voice: a sentence or two. "
                        "They have seen the headline, so do not read it to them, and add no facts "
                        "of your own."
                    ),
                },
                "would_share_with": {
                    "type": "string",
                    "description": (
                        "Who in your community would you talk to about this news? "
                        "Name a specific person or group."
                    ),
                },
                "magnitude": {
                    "type": "string",
                    "enum": ["none", "minor", "moderate", "major"],
                    "description": (
                        "How big a deal this news feels to you personally. Optional — "
                        "default to 'minor' for routine items, 'major' if it directly threatens "
                        "you or your family."
                    ),
                },
            },
            "required": ["emotional_response", "impact_on_vote", "reasoning", "would_share_with"],
        },
    }


classify_interaction_tool = {
    "name": "ClassifyInteraction",
    "description": (
        "Classify how a person interacted with you in a conversation so you can adjust "
        "your level of trust toward them. Call this AFTER an exchange, reflecting on the "
        "tone of the exchange overall."
    ),
    "input_schema": {
        "type": "object",
        "properties": {
            "tone": {
                "type": "string",
                "enum": ["agreeable", "challenging", "curious", "hostile"],
                "description": (
                    "The dominant tone of the person's behavior toward you. "
                    "'agreeable' = warmly supportive; 'challenging' = pushes back but "
                    "respectfully; 'curious' = sincerely asking and listening; "
                    "'hostile' = rude, dismissive, or attacking."
                ),
            },
            "trust_delta": {
                "type": "integer",
                "minimum": -15,
                "maximum": 15,
                "description": (
                    "Change in trust toward this person. Positive numbers increase trust "
                    "(0..+15); negative numbers decrease it (-15..0). Typical values: "
                    "+5 curious, +3 agreeable, -2 challenging, -10 hostile."
                ),
            },
            "reasoning": {
                "type": "string",
                "description": "One sentence explaining why this trust change feels right.",
            },
        },
        "required": ["tone", "trust_delta", "reasoning"],
    },
}


# ── Static, scenario-free schemas. Provider/translation tests need raw tool
#    shapes without loading civic content, so these deliberately use neutral
#    placeholder language and ids.

_DEFAULT_TOPIC_PHRASE = "the civic question at hand"
_DEFAULT_STANCES = ["option-a", "option-b", "undecided"]

discuss_tool = _base_discuss(_DEFAULT_TOPIC_PHRASE)
form_opinion_tool = make_form_opinion(_DEFAULT_STANCES, _DEFAULT_TOPIC_PHRASE)
react_to_news_tool = _base_react_to_news(_DEFAULT_TOPIC_PHRASE)

TOOL_REGISTRY: dict[str, dict] = {
    "Discuss": discuss_tool,
    "FormOpinion": form_opinion_tool,
    "ReactToNews": react_to_news_tool,
    "ClassifyInteraction": classify_interaction_tool,
}


def build_tools(scenario) -> dict[str, dict]:
    """
    Build the per-scenario tool registry.

    FormOpinion's `candidate` enum becomes ``scenario.valid_stance_ids`` and
    the Discuss / FormOpinion / ReactToNews descriptions are templated with
    the scenario title. ClassifyInteraction is scenario-independent.
    """
    topic_phrase = scenario.title
    return {
        "Discuss": _base_discuss(topic_phrase),
        "FormOpinion": make_form_opinion(scenario.valid_stance_ids, topic_phrase),
        "ReactToNews": _base_react_to_news(topic_phrase),
        "ClassifyInteraction": copy.deepcopy(classify_interaction_tool),
    }


def get_tools(tool_names: list[str], scenario=None) -> list[dict]:
    """
    Return tool schema dicts for the given tool names.

    With a scenario, tools come from `build_tools(scenario)` (dynamic stance
    enum + templated wording); without one, the neutral static registry is
    used for provider-level operations and tests.
    """
    registry = build_tools(scenario) if scenario is not None else TOOL_REGISTRY
    return [registry[name] for name in tool_names if name in registry]


# ── Reading an answer ──────────────────────────────────────────────────────

#: What a model writes in a field it has nothing for.
_NOTHING = {"", "null", "none", "n/a"}
_WRITTEN_NUMBER = re.compile(r"\s*([+-]?\d+(?:\.\d+)?)\s*%?\s*")


def read_answer(answer: object, tool: dict, names: dict[str, str] | None = None) -> dict:
    """What a model put into ``tool``, each field in the type its schema gives it.

    What can be read is read, however it was written: a listed word in capitals,
    a number in quotes, a list as text. Everything else is left out (a word that
    is not on the list, a null, a field nobody asked for, an answer that is no
    form at all), and there the caller has what the engine would have said
    itself. ``names`` are what else a listed word may be called.
    """
    called = {_plain(name): word for name, word in (names or {}).items()}
    return _read(answer, tool["input_schema"], called) or {}


def _read(value: object, spec: dict, called: dict[str, str]) -> object:
    """``value`` in the type ``spec`` asks for, or None."""
    kind = spec["type"]
    if isinstance(value, str) and kind in ("array", "object"):
        value = _unpacked(value)
    if isinstance(value, list) and kind != "array" and len(value) == 1:
        value = value[0]
    if kind == "object":
        if not isinstance(value, dict):
            return None
        return {
            name: field
            for name, one in spec["properties"].items()
            if value.get(name) is not None
            and (field := _read(value[name], one, called)) is not None
        }
    if kind == "array":
        rows = value if isinstance(value, list) else [value]
        return [row for one in rows if (row := _read(one, spec["items"], called))]
    if kind == "string":
        return _word(value, spec.get("enum"), called)
    return _number(value, spec)


def _unpacked(text: str) -> object:
    """A form or a list that came as text: as JSON, or the way people list things."""
    try:
        return json.loads(text)
    except (ValueError, RecursionError):
        return [part.strip() for part in re.split(r"[,;\n]", text)]


def _plain(word: str) -> str:
    return re.sub(r"[\s_-]+", " ", word).strip().lower()


def _word(value: object, listed: list[str] | None, called: dict[str, str]) -> str | None:
    if not isinstance(value, str):
        return None
    said = _plain(value)
    if listed is None:
        return None if said in _NOTHING else value.strip()
    return next((word for word in listed if _plain(word) == said or word == called.get(said)), None)


def _number(value: object, spec: dict) -> float | None:
    if isinstance(value, str) and (written := _WRITTEN_NUMBER.fullmatch(value)):
        value = float(written[1])
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        return None
    if isinstance(value, float) and not math.isfinite(value):
        return None
    if spec["type"] == "integer" and 0 < abs(value) < 1:
        return None  # a share of something, and no telling of what
    value = min(spec.get("maximum", value), max(spec.get("minimum", value), value))
    return round(value) if spec["type"] == "integer" else float(value)
