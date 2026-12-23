"""
Headlines: how one reaches a town, and who says something about it.

Everybody present hears it and their ledger moves. The voices each work out
what they make of it, but only the few it touches most say so out loud: a
town reads the paper more than it announces it.
"""

from __future__ import annotations

import logging
import re

from backend.community.typeset import typeset, unwrapped
from backend.core.types import (
    AgentSpeechEvent,
    AgentState,
    CivicAgentState,
    NewsInjectedEvent,
    NewsReaction,
    NewsReactionEvent,
)

from . import prompts, threads
from .context import Context
from .live import clip_text
from .talk import SPEECH_LIMIT

logger = logging.getLogger(__name__)

#: How many voices, and how many neighbors, remark on a headline in each town.
_VOICES_ALOUD = 2
_NEIGHBORS_ALOUD = 1
_TONE = {"angry": "negative", "anxious": "negative", "hopeful": "positive"}
#: How the morning after feels, by how their choice did.
_AFTER = {"won": "hopeful", "lost": "anxious", "neither": "indifferent"}


#: Words that make a headline bad news, when nobody has authored what it does.
_GRIM_RE = re.compile(
    r"\b(raid|detain|deport|arrest|layoff|lay off|laid off|shut|clos(?:e|ed|es|ing|ure)|cut|cuts|"
    r"cutting|los(?:e|es|ing|s)|fire|flood|crash|collaps|fraud|evict|strike|warn|risk|threat|"
    r"shortage|death|dies|died|killed|injur|displac|reject|denied|delay)",
    re.IGNORECASE,
)


class Headline:
    """One item as the engine handles it: authored, or made up on the spot."""

    def __init__(
        self, news_id: str, headline: str, description: str = "", *, neutral: bool = False
    ) -> None:
        self.id = news_id
        self.headline = headline
        self.description = description
        self.effects: list = []
        self.towns: list[str] = []
        self.neutral = neutral
        self.grim = not neutral and bool(_GRIM_RE.search(f"{headline} {description}"))


class News:
    def __init__(self, ctx: Context) -> None:
        self.ctx = ctx

    async def run(self, town: str, present: list[AgentState], items: list, round_num: int) -> None:
        for item in items:
            await self.ctx.bus.publish(
                NewsInjectedEvent(
                    headline=item.headline,
                    description=item.description,
                    round=round_num,
                    news_id=item.id,
                    towns=list(item.towns),
                )
            )
            self.ctx.mind.landed.add(item.id)
            await self._reactions(town, present, item, round_num)

    async def morning_after(
        self, town: str, agents: list[AgentState], election: dict, round_num: int, day: int | None
    ) -> None:
        """The count, as the last headline: it moves nobody's ledger."""
        winner, margin = election.get("winner"), election.get("margin", 0)
        headline = (
            f"The count is in: {self.ctx.label(winner)}, by {margin} vote{'s' if margin != 1 else ''}"
            if winner
            else "The count is in, and it is a tie"
        )
        tally = ", ".join(f"{self.ctx.label(o)} {n}" for o, n in election["tally"].items())
        eligible = election.get("eligible", 0)
        voted = round(election.get("turnout", 0) * eligible)
        item = Headline(
            f"result-{day or round_num}",
            headline,
            f"{tally}. Of the {eligible} residents who could vote, {voted} did.",
            neutral=True,
        )
        await self.ctx.bus.publish(
            NewsInjectedEvent(
                headline=item.headline,
                description=item.description,
                round=round_num,
                news_id=item.id,
                towns=[town],
            )
        )
        await self._reactions(town, agents, item, round_num, winner=winner, result=True)

    # ── Reactions ────────────────────────────────────────────────────────

    async def _reactions(
        self,
        town: str,
        present: list[AgentState],
        item,
        round_num: int,
        *,
        winner: str | None = None,
        result: bool = False,
    ) -> None:
        ctx, ref = self.ctx, f"news:{item.id}"
        people = sorted(
            (a for a in present if a.state != CivicAgentState.ERROR), key=lambda a: a.agent_id
        )
        ctx.note_text(town, f"{item.headline} {item.description}", 1.0)
        landed: list[tuple[float, AgentState, dict, str | None]] = []
        for agent in people:
            entries, reaction = ctx.model.apply_news(
                agent, item, round_num, ref, salience=ctx.town_salience(town)
            )
            if agent.beliefs is not None:
                threads.read_in_the_news(ctx.mind, agent, item, ref, round_num)
            if result:
                line = ctx.accounts.morning_after(agent, winner, ctx.seed(round_num))
                reaction["emotional_response"] = _AFTER[ctx.accounts.fared(agent, winner)]
            else:
                line = ctx.accounts.on_news(
                    agent, item.id, item, reaction["impact_on_vote"], ctx.seed(round_num)
                )
            landed.append((sum(abs(e.delta) for e in entries), agent, reaction, line))

        asked = [row[1:] for row in landed if row[1].definition.tier == "voice"]
        answers = await ctx.each(
            [agent for agent, _, _ in asked],
            [self._ask(agent, item, reaction, line) for agent, reaction, line in asked],
        )
        said = {
            agent.agent_id: answer
            for (agent, _, _), answer in zip(asked, answers, strict=True)
            if answer
        }
        aloud = self._who_speaks(landed, said, round_num, item.id)
        for moved, agent, reaction, line in landed:
            emotion, impact, text = said.get(agent.agent_id) or (
                reaction["emotional_response"],
                reaction["impact_on_vote"],
                line or "",
            )
            agent.remember(
                "news",
                round_num,
                f"{prompts.when(ctx.spec)}: you heard “{item.headline}”."
                + (f" {first}" if (first := clip_text(text, 160)) else ""),
                refs=[ref],
                salience=min(1.0, 0.4 + moved * 2),
            )
            if agent.agent_id in said:
                await self._publish_reaction(agent, town, item, emotion, impact, text)
            if agent.agent_id in aloud and text:
                await self._publish_remark(agent, town, emotion, text)

    def _who_speaks(self, landed, said: dict, round_num: int, news_id: str) -> set[str]:
        """The most affected voices with something to say, and one neighbor."""
        rng = self.ctx.rng(
            f"news-voice:{news_id}", landed[0][1].definition.town if landed else "", round_num
        )
        order = sorted(landed, key=lambda row: (-row[0], rng.random()))
        voices = [
            a.agent_id
            for _, a, _, line in order
            if a.definition.tier == "voice" and (said.get(a.agent_id, ("", "", ""))[2] or line)
        ]
        neighbors = [a.agent_id for _, a, _, line in order if a.definition.tier != "voice" and line]
        return {*voices[:_VOICES_ALOUD], *neighbors[:_NEIGHBORS_ALOUD]}

    async def _ask(
        self, agent: AgentState, item, reaction: dict, line: str | None
    ) -> tuple[str, str, str] | None:
        """One voice's reaction: (emotion, impact, words). None if the provider failed."""
        ctx = self.ctx
        agent.state = CivicAgentState.OBSERVING
        result = await ctx.call(
            prior={"phase": "news", **reaction, "say": line or ""},
            system_prompt=ctx.system_prompt(agent),
            messages=[
                {
                    "role": "user",
                    "content": prompts.news_message(
                        ctx.scenario, item.headline, item.description, prompts.when(ctx.spec)
                    ),
                }
            ],
            tools=ctx.tools(["ReactToNews"]),
            max_tokens=1200,
            model=agent.definition.model,
        )
        if result.get("stop_reason") == "error":
            logger.error("No reaction from %s: %s", agent.agent_id, result.get("error"))
            agent.state = CivicAgentState.ERROR
            return None
        agent.state = CivicAgentState.IDLE
        said = ctx.read(result, "ReactToNews")
        return (
            said.get("emotional_response", reaction["emotional_response"]),
            said.get("impact_on_vote", reaction["impact_on_vote"]),
            typeset(unwrapped(said.get("reasoning") or line or "")),
        )

    async def _publish_reaction(
        self, agent: AgentState, town: str, item, emotion: str, impact: str, text: str
    ) -> None:
        await self.ctx.bus.publish(
            NewsReactionEvent(
                reaction=NewsReaction(
                    agent_id=agent.agent_id,
                    agent_name=agent.definition.name,
                    town=town,
                    headline=item.headline,
                    event=item.headline,
                    emotional_response=emotion,  # type: ignore[arg-type]
                    impact_on_vote=impact,  # type: ignore[arg-type]
                    reasoning=text,
                )
            )
        )

    async def _publish_remark(self, agent: AgentState, town: str, emotion: str, text: str) -> None:
        await self.ctx.bus.publish(
            AgentSpeechEvent(
                agent_id=agent.agent_id,
                agent_name=agent.definition.name,
                town=town,
                text=clip_text(text, SPEECH_LIMIT),
                location=agent.current_location,
                sentiment=_TONE.get(emotion, "neutral"),  # type: ignore[arg-type]
            )
        )
