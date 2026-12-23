"""
Deterministic mock provider — a full simulation with zero credentials.

Every choice is seeded from a hash of the inputs (system prompt + last user
message + tool name), so identical inputs always produce identical outputs
and the whole test suite / demo runs without a network. Flavor is derived
from the prompts themselves: the agent's name is parsed from the persona
("You are Carlos Restrepo, ..."), and concerns are pulled from "Top concerns:"
or "Top issues:" lines, or civic keywords found in the prompt text, with a
generic fallback. What a resident says to a visitor is in mock_chat.py.

Env vars:
- MOCK_DELAY_S — per-call async sleep (default 0.05) so the live UI animates.
"""

import asyncio
import hashlib
import json
import logging
import os
import re
from typing import Any

from . import mock_chat
from .base import UsageTracker

logger = logging.getLogger(__name__)

DEFAULT_MOCK_DELAY_S = 0.05

# ── Prompt parsing ─────────────────────────────────────────────

_NAME_RE = re.compile(r"You are ([A-Z][a-zA-Z'’.\-]+(?:\s[A-Z][a-zA-Z'’.\-]+){0,3})")

_CONCERN_LINE_RES = [
    re.compile(r"[Tt]op concerns[^:\n]*:\s*([^\n]+)"),
    re.compile(r"[Tt]op issues:\s*([^\n]+)"),
]
# Not followed by a closing bracket that was opened earlier.
_OUTSIDE_BRACKETS = r"(?![^()]*\))"

# Civic topics scanned for in the prompt body when no explicit list exists.
_CIVIC_KEYWORDS = [
    "healthcare",
    "health insurance",
    "immigration",
    "property taxes",
    "taxes",
    "housing",
    "rent",
    "schools",
    "education",
    "college",
    "childcare",
    "cost of living",
    "small business",
    "public safety",
    "traffic",
    "transit",
    "jobs",
    "wages",
    "insurance",
]

_GENERIC_CONCERNS = ["the cost of living", "property taxes", "local schools"]

# ── Deterministic flavor templates ─────────────────────────────
# For a caller with nothing prepared. In a run the engine has found the words
# already (see ``_as_written``), so none of these is ever spoken in a town.

_DISCUSS_TEMPLATES = [
    "I keep coming back to {concern}. I'd like a plan, not another speech.",
    "Nobody around here is done talking about {concern}. I know I'm not.",
    "You know where I am on {concern}. It lands on people like us first.",
    "Between you and me, {concern} got worse this year.",
    "We talk about {concern} at dinner. Then somebody changes the subject.",
]

_TAKEAWAY_TEMPLATES = [
    "We talked about {concern}. I'm still thinking about it.",
    "I care more about {concern} than I thought.",
    "I went home thinking about {concern}.",
    "Somebody else's side of {concern}. I'll be chewing on that.",
]

_REASONING_TEMPLATES = [
    "{lean_cap}. It comes down to {concern}.",
    "I've listened to everybody, and {lean}. {concern_cap} is why.",
    "It's {concern} for me and my family, so {lean}.",
]

_SHARE_WITH = [
    "my family over dinner",
    "the regulars at the shop",
    "my neighbors on the block",
    "my sister",
    "the folks at church",
    "my coworkers on break",
    "the parents at school pickup",
    "whoever sits next to me on the train",
    "the group chat, immediately",
]

# What somebody says about a headline comes in two halves, each seeded on its
# own: a word about the story and what it means at home. When the story names a
# civic topic, the first half names that topic and not whatever else is on their
# mind, so a headline about healthcare is not met with one about college.

_NEWS_TOPIC_HOOKS = [
    "So now it's {topic}. It was always going to be.",
    "I heard about it before lunch. News about {topic} gets around.",
    "I read it twice. Anything on {topic}, I read twice.",
    "Half the town will have something to say about {topic} by dinner.",
    "I don't jump at every headline, but {topic} gets me every time.",
    "That's {topic} again. On my block it's people, not a headline.",
    "Everybody's got a promise about {topic}. I'll wait and see.",
    "I wasn't planning to think about {topic} today. Here I am.",
]

_NEWS_GENERIC_HOOKS = [
    "That got around fast. It got to me by lunch.",
    "I had to sit with it a minute.",
    "There's a lot of noise. I heard that one, though.",
    "I let most headlines go by. Not that one.",
    "They'll be talking about it at the counter all week.",
    "I shrugged. Then I stopped shrugging.",
]

_NEWS_STAKES = [
    "At my house it comes out as {concern}.",
    "For me that's {concern}, and I know what that costs.",
    "I'll be watching what it does to {concern}.",
    "Somebody tell me what it means for {concern}.",
    "It's still {concern} that keeps me up.",
    "Ask anybody at my table. It's about {concern}.",
    "Tell me what it does for {concern}, and then I'll clap.",
    "It all runs into {concern} sooner or later.",
]

# When the story is about the very thing on their mind, naming it twice in one
# breath reads like a form.
_NEWS_SAME_TOPIC_STAKES = [
    "That's not a headline to me. That's my week.",
    "I've been telling people that all year.",
    "We already budget around it at home.",
    "I've waited a long time for somebody to bring it up.",
    "That's not news to me. That's Tuesday.",
]

_TRUST_DELTAS = {"curious": 5, "agreeable": 3, "challenging": -2, "hostile": -10}


def _seed(*parts: str) -> int:
    digest = hashlib.sha256("||".join(parts).encode("utf-8")).digest()
    return int.from_bytes(digest[:8], "big")


def _pick(seq: list, seed: int) -> Any:
    return seq[seed % len(seq)]


def _extract_name(system_prompt: str) -> str:
    match = _NAME_RE.search(system_prompt or "")
    return match.group(1) if match else "a local resident"


def _split_list(text: str) -> list[str]:
    """The items of a list written on one line. Semicolons part them where there
    are any, else commas do. Neither counts inside brackets."""
    mark = ";" if re.search(f";{_OUTSIDE_BRACKETS}", text) else ","
    items = [i.strip(" .") for i in re.split(f"{mark}{_OUTSIDE_BRACKETS}", text)]
    return [item for item in items if item]


def _extract_concerns(system_prompt: str) -> list[str]:
    """What matters to them, each as their file or their last opinion puts it."""
    text = system_prompt or ""
    for pattern in _CONCERN_LINE_RES:
        match = pattern.search(text)
        listed = _split_list(match.group(1)) if match else []
        if listed:
            return listed

    concerns: list[str] = []
    lowered_text = text.lower()
    for keyword in _CIVIC_KEYWORDS:
        if keyword in lowered_text and keyword not in concerns:
            concerns.append(keyword)
        if len(concerns) >= 4:
            break
    return concerns or list(_GENERIC_CONCERNS)


def _news_topic(news: str) -> str | None:
    """The first recognizable civic topic mentioned by the story itself."""
    lowered = (news or "").lower()
    for keyword in _CIVIC_KEYWORDS:
        if keyword in lowered:
            return keyword
    return None


def _relevant_concern(concerns: list[str], news: str, seed: int) -> str:
    """Prefer a persona concern the story actually touches; else seeded pick."""
    lowered = (news or "").lower()
    matching = [c for c in concerns if c.lower() in lowered]
    if matching:
        return _pick(matching, seed)
    return _pick(concerns, seed)


def _schema_props(tool: dict) -> dict:
    return tool.get("input_schema", {}).get("properties", {})


def _schema_enum(tool: dict, field: str, default: list) -> list:
    enum = _schema_props(tool).get(field, {}).get("enum")
    return list(enum) if enum else list(default)


def _last_user_message(messages: list[dict]) -> str:
    for message in reversed(messages or []):
        if message.get("role") == "user":
            content = message.get("content", "")
            if isinstance(content, list):
                content = " ".join(str(b.get("text", "")) for b in content if isinstance(b, dict))
            return str(content)
    return ""


class MockProvider:
    """Fully deterministic, zero-network stand-in with the standard contract.

    With an engine ``prior`` (passed because ``supports_engine_prior`` is true)
    the mock is a reader, not a writer: the engine has already found the words
    a resident would say and where their ledger puts them, and the mock hands
    exactly that back. A visitor's question is answered from the prompt
    (mock_chat.py). Anything else falls back on the hash-seeded templates above.
    """

    provider_name = "mock"
    supports_engine_prior = True

    def __init__(self, max_concurrent: int = 10):
        # max_concurrent accepted for interface parity; the mock has no
        # rate limit to protect.
        try:
            self._delay = float(os.environ.get("MOCK_DELAY_S", DEFAULT_MOCK_DELAY_S))
        except ValueError:
            self._delay = DEFAULT_MOCK_DELAY_S
        self._usage = UsageTracker()
        # Per-agent FormOpinion call counts drive the upward confidence drift.
        self._opinion_calls: dict[str, int] = {}

    # ── Tool handlers ──────────────────────────────────────────

    @staticmethod
    def _as_written(tool_name: str, prior: dict) -> dict | None:
        """The engine's own words for this turn, when it has supplied them."""
        phase = prior.get("phase")
        if tool_name == "Discuss" and phase == "discuss":
            return {
                "response": prior.get("say", ""),
                "topic": prior.get("topic", ""),
                "sentiment": prior.get("sentiment", "neutral"),
                "gesture": prior.get("gesture", "none"),
                "key_takeaway": "",
            }
        if tool_name == "FormOpinion" and phase in ("seed", "opinion"):
            return {
                "candidate": prior["stance"],
                "confidence": prior["confidence"],
                "reasoning": prior["reasoning"],
                "reason": prior["reason"],
                "influences": prior["influences"],
            }
        if tool_name == "ReactToNews" and phase == "news":
            return {
                "emotional_response": prior["emotional_response"],
                "impact_on_vote": prior["impact_on_vote"],
                "reasoning": prior["say"],
            }
        return None

    def _discuss(self, tool: dict, seed: int, concerns: list[str]) -> dict:
        concern = _pick(concerns, seed)
        sentiments = _schema_enum(tool, "sentiment", ["positive", "negative", "neutral"])
        gestures = _schema_enum(tool, "gesture", ["nod", "shrug", "point", "none"])
        return {
            "response": _pick(_DISCUSS_TEMPLATES, seed).format(concern=concern),
            "topic": concern,
            "sentiment": _pick(sentiments, seed >> 8),
            "key_takeaway": _pick(_TAKEAWAY_TEMPLATES, seed >> 16).format(concern=concern),
            "gesture": _pick(gestures, seed >> 24),
        }

    def _form_opinion(self, tool: dict, name: str, concerns: list[str]) -> dict:
        # The stance roster comes from the tool schema (build_tools() bakes the
        # active scenario's option ids into the enum). A tool without an enum
        # gets the only scenario-agnostic stance there is: undecided. Never
        # fall back to a hardcoded candidate list from one scenario.
        stances = _schema_enum(tool, "candidate", ["undecided"])
        # Stance is seeded from the agent identity alone, so it stays stable
        # for that agent across every call even as the prompt accretes memories.
        agent_seed = _seed(name, "FormOpinion", str(stances))
        stance = _pick(stances, agent_seed)

        calls = self._opinion_calls.get(name, 0) + 1
        self._opinion_calls[name] = calls
        # Confidence drifts upward each round; undecided stays tentative.
        confidence = min(95, 38 + (agent_seed % 11) + (calls - 1) * 9)
        if stance == "undecided":
            confidence = min(confidence, 55)

        concern = _pick(concerns, agent_seed >> 8)
        lean = (
            "I'm still not settled on anyone" if stance == "undecided" else f"I'm leaning {stance}"
        )
        reasoning = _pick(_REASONING_TEMPLATES, agent_seed >> 16).format(
            lean=lean,
            lean_cap=lean[0].upper() + lean[1:],
            concern=concern,
            concern_cap=concern[0].upper() + concern[1:],
        )
        result: dict = {
            "candidate": stance,
            "confidence": confidence,
            "reasoning": reasoning,
            "top_issues": concerns[:3],
        }
        if "dealbreaker" in _schema_props(tool) and agent_seed % 3 != 0:
            result["dealbreaker"] = f"If they let go of {concern}, they lose me."
        return result

    def _react_to_news(self, tool: dict, seed: int, concerns: list[str], news: str) -> dict:
        emotions = _schema_enum(
            tool,
            "emotional_response",
            ["angry", "hopeful", "anxious", "indifferent", "confused"],
        )
        impacts = _schema_enum(
            tool,
            "impact_on_vote",
            ["strengthens_current", "weakens_current", "changes_mind", "no_effect"],
        )
        topic = _news_topic(news)
        concern = _relevant_concern(concerns, news, seed)
        if topic:
            hook = _pick(_NEWS_TOPIC_HOOKS, seed >> 24).format(topic=topic)
        else:
            hook = _pick(_NEWS_GENERIC_HOOKS, seed >> 24)
        if topic and (topic in concern.lower() or concern.lower() in topic):
            stake = _pick(_NEWS_SAME_TOPIC_STAKES, seed >> 48)
        else:
            stake = _pick(_NEWS_STAKES, seed >> 48).format(concern=concern)
        result = {
            "emotional_response": _pick(emotions, seed >> 8),
            "impact_on_vote": _pick(impacts, seed >> 16),
            "reasoning": f"{hook} {stake}",
            "would_share_with": _pick(_SHARE_WITH, seed >> 32),
        }
        if "magnitude" in _schema_props(tool):
            magnitudes = _schema_enum(tool, "magnitude", ["none", "minor", "moderate", "major"])
            result["magnitude"] = _pick(magnitudes, seed >> 40)
        return result

    def _classify_interaction(self, tool: dict, seed: int, message: str) -> dict:
        tones = _schema_enum(tool, "tone", ["agreeable", "challenging", "curious", "hostile"])
        heard = mock_chat.tone(message)
        tone = heard if heard in tones else _pick(tones, seed)
        delta_schema = _schema_props(tool).get("trust_delta", {})
        minimum = delta_schema.get("minimum", -15)
        maximum = delta_schema.get("maximum", 15)
        delta = max(minimum, min(maximum, _TRUST_DELTAS.get(tone, 0)))
        return {
            "tone": tone,
            "trust_delta": delta,
            "reasoning": f"They came across as {tone}, and that shaped how much I trust them.",
        }

    def _fill_generic(self, tool: dict, seed: int, concerns: list[str]) -> dict:
        """Plausible input for a tool this mock has no bespoke handler for."""
        concern = _pick(concerns, seed)
        filled: dict = {}
        for i, (field, spec) in enumerate(_schema_props(tool).items()):
            field_seed = seed >> (i % 6 * 8)
            if "enum" in spec:
                filled[field] = _pick(list(spec["enum"]), field_seed)
            elif spec.get("type") == "string":
                filled[field] = (
                    f"Thinking about {concern}, that's my honest read on {field.replace('_', ' ')}."
                )
            elif spec.get("type") == "integer":
                low = spec.get("minimum", 0)
                high = spec.get("maximum", low + 10)
                filled[field] = low + field_seed % (high - low + 1)
            elif spec.get("type") == "number":
                low = spec.get("minimum", 0)
                high = spec.get("maximum", low + 1)
                filled[field] = low + (field_seed % 100) / 100 * (high - low)
            elif spec.get("type") == "boolean":
                filled[field] = field_seed % 2 == 0
            elif spec.get("type") == "array":
                filled[field] = [concern]
            elif spec.get("type") == "object":
                filled[field] = {}
        return filled

    # ── Contract ───────────────────────────────────────────────

    async def call_agent(
        self,
        system_prompt: str,
        messages: list[dict],
        tools: list[dict] | None = None,
        max_tokens: int = 500,
        model: str | None = None,
        prior: dict | None = None,
    ) -> dict:
        if self._delay > 0:
            await asyncio.sleep(self._delay)

        name = _extract_name(system_prompt)
        notes = _extract_concerns(system_prompt)
        concerns = [mock_chat.subject(note) or note for note in notes]
        last_user = _last_user_message(messages)

        text = ""
        tool_use: dict | None = None

        if tools:
            by_name = {t.get("name", ""): t for t in tools}
            # Mirror the priority a real agent shows: crystallize opinions
            # and reactions before free-form discussion.
            tool_name = next(
                (
                    n
                    for n in (
                        "FormOpinion",
                        "ReactToNews",
                        "ClassifyInteraction",
                        "Discuss",
                    )
                    if n in by_name
                ),
                tools[0].get("name", ""),
            )
            tool = by_name.get(tool_name, tools[0])
            seed = _seed(system_prompt or "", last_user, tool_name)

            written = self._as_written(tool_name, prior) if prior else None
            if written is not None:
                tool_input = written
            elif tool_name == "Discuss":
                tool_input = self._discuss(tool, seed, concerns)
            elif tool_name == "FormOpinion":
                tool_input = self._form_opinion(tool, name, concerns)
            elif tool_name == "ReactToNews":
                tool_input = self._react_to_news(tool, seed, concerns, last_user)
            elif tool_name == "ClassifyInteraction":
                tool_input = self._classify_interaction(tool, seed, last_user)
            else:
                tool_input = self._fill_generic(tool, seed, concerns)

            tool_use = {
                "name": tool_name,
                "input": tool_input,
                "id": f"tu_mock_{seed % 100_000_000:08d}",
            }
        else:
            seed = _seed(system_prompt or "", last_user, "chat")
            text = mock_chat.reply(system_prompt or "", last_user, notes, seed)

        # Rough, deterministic token estimate (~4 chars per token) so the
        # UI's usage counters move; cost stays 0.
        input_chars = len(system_prompt or "") + sum(
            len(str(m.get("content", ""))) for m in (messages or [])
        )
        output_chars = len(text) if text else len(json.dumps(tool_use["input"]))
        input_tokens = input_chars // 4
        output_tokens = max(1, output_chars // 4)
        self._usage.record(input_tokens=input_tokens, output_tokens=output_tokens)

        return {
            "text": text,
            "tool_use": tool_use,
            "input_tokens": input_tokens,
            "output_tokens": output_tokens,
            "cost": 0.0,
            "stop_reason": "tool_use" if tool_use else "end_turn",
        }

    def get_usage_report(self) -> dict:
        return self._usage.report(provider=self.provider_name, default_model="mock")

    def reset_usage(self) -> None:
        self._usage.reset()
        self._opinion_calls.clear()
