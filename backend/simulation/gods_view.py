"""
God's View: a development nobody scripted, put to everyone at once.

It reaches people the way a headline does. For the neighbors that is the whole
story: their ledger moves and they say a word about it. The voices are asked
what they make of it, and one who is moved is asked again where they stand.
Somebody who has voted may change their mind like anyone. Their ballot stays
what it was.
"""

from __future__ import annotations

import asyncio
import logging

from backend.community.typeset import typeset, unwrapped
from backend.core.scenario import NewsEffectSpec
from backend.core.types import (
    AgentState,
    CivicAgentState,
    GodViewInjectionEvent,
    InfluenceRef,
    NewsReaction,
    Opinion,
    OpinionChangedEvent,
    OpinionTrigger,
)

from . import prompts
from .context import Context
from .live import clip_text
from .news import Headline

logger = logging.getLogger(__name__)

_NOTHING = {"emotional_response": "indifferent", "impact_on_vote": "no_effect"}


class GodsView:
    def __init__(self, ctx: Context) -> None:
        self.ctx = ctx

    async def inject(
        self, description: str, people: list[AgentState], round_num: int = 0, number: int = 1
    ) -> list[NewsReaction]:
        """``round_num`` is how far the run has got, and ``number`` tells this
        development from the others these people have been asked about."""
        await self.ctx.bus.publish(
            GodViewInjectionEvent(variable="god_view", description=description)
        )
        answers = await asyncio.gather(
            *[self.react(agent, description, round_num, number) for agent in people],
            return_exceptions=True,
        )
        for failed in (a for a in answers if isinstance(a, BaseException)):
            logger.error("God's View reaction failed: %s", failed)
        return [a for a in answers if isinstance(a, NewsReaction)]

    async def react(
        self, agent: AgentState, description: str, round_num: int = 0, number: int = 1
    ) -> NewsReaction:
        ctx, ref, item = self.ctx, f"god:{number}", self._as_news(description, number)
        if agent.state == CivicAgentState.ERROR:
            agent.state = CivicAgentState.IDLE  # that was another question
        derived, line = _NOTHING, None
        if agent.beliefs is not None:
            _, derived = ctx.model.apply_news(agent, item, round_num, ref)
            line = ctx.accounts.on_news(
                agent, item.id, item, derived["impact_on_vote"], ctx.seed(round_num), asked=True
            )
        answer = {**derived, "reasoning": line or ""}
        if agent.definition.tier == "voice":
            asked = await self._ask(agent, item, derived, line)
            if asked is None:
                agent.state = CivicAgentState.ERROR
                answer = {**_NOTHING, "reasoning": "(no reaction: resident unavailable)"}
                return self._reaction(agent, description, answer)
            answer = asked
        if answer["impact_on_vote"] != "no_effect":
            await self._reconsider(agent, item, answer, round_num, ref)
        agent.remember(
            "god_view",
            round_num,
            f"You heard: “{item.headline}” {answer['reasoning']}".strip(),
            refs=[ref],
            salience=0.7,
        )
        return self._reaction(agent, description, answer)

    def _as_news(self, description: str, number: int) -> Headline:
        """It reaches them as a headline does. One the package wrote may say what it
        does to the case for each option. Any other is filed by the words in it."""
        item = Headline(f"god-{number}", clip_text(description, 160), description)
        written = (p for p in self.ctx.scenario.god_scenarios if p["description"] == description)
        for effect in next(written, {}).get("effects", []):
            item.effects.append(NewsEffectSpec.model_validate(effect))
        return item

    @staticmethod
    def _reaction(agent: AgentState, description: str, answer: dict) -> NewsReaction:
        return NewsReaction(
            agent_id=agent.agent_id,
            agent_name=agent.definition.name,
            town=agent.definition.town,
            headline=description,
            event=description,
            emotional_response=answer["emotional_response"],
            impact_on_vote=answer["impact_on_vote"],
            reasoning=answer["reasoning"] or "Nothing to say about it.",
        )

    async def _ask(
        self, agent: AgentState, item: Headline, derived: dict, line: str | None
    ) -> dict | None:
        ctx = self.ctx
        result = await ctx.call(
            prior={"phase": "news", **derived, "say": line or ""},
            system_prompt=ctx.system_prompt(agent),
            messages=[
                {
                    "role": "user",
                    "content": prompts.news_message(
                        ctx.scenario, item.headline, item.description, "Just now"
                    ),
                }
            ],
            tools=ctx.tools(["ReactToNews"]),
            max_tokens=700,
            model=agent.definition.model,
        )
        if result.get("stop_reason") == "error":
            logger.error("No reaction from %s: %s", agent.agent_id, result.get("error"))
            return None
        said = ctx.read(result, "ReactToNews")
        return {
            "emotional_response": said.get("emotional_response", derived["emotional_response"]),
            "impact_on_vote": said.get("impact_on_vote", derived["impact_on_vote"]),
            "reasoning": typeset(unwrapped(said.get("reasoning") or line or "")),
        }

    async def _reconsider(
        self, agent: AgentState, item: Headline, answer: dict, round_num: int, ref: str
    ) -> None:
        """Where it leaves them. A neighbor's stance is what their ledger now
        reads. A voice says for itself: anything at all if the news has changed
        its mind, since only it has read the news; otherwise what its own
        reasons have brought within reach."""
        ctx, before = self.ctx, agent.current_opinion
        undecided = ctx.scenario.undecided_id
        held = before.candidate if before else undecided
        now = ctx.model.readout(agent.beliefs) if agent.beliefs else None
        opinion = Opinion(
            candidate=now.stance if now else held,
            confidence=now.confidence if now else (before.confidence if before else 50),
            reasoning=answer["reasoning"] or f"After “{item.headline}”",
            top_issues=list(before.top_issues) if before else agent.definition.top_concerns[:3],
            round_number=round_num,
        )
        if agent.definition.tier == "voice":
            order = [*ctx.option_order(agent), undecided]
            if answer["impact_on_vote"] != "changes_mind" and agent.beliefs is not None:
                near = ctx.model.reachable_stances(agent.beliefs, held)
                order = [s for s in order if s in near]
            if not await self._ask_again(agent, item, opinion, order):
                return
        elif opinion.candidate == held:
            return
        agent.opinions.append(opinion)
        if agent.beliefs is not None:
            ctx.model.adopt_stance(
                agent.beliefs, opinion.candidate, round_num, ref, note=clip_text(item.headline, 120)
            )
            ctx.model.note_readout(agent.beliefs, opinion.candidate)
        await ctx.bus.publish(
            OpinionChangedEvent(
                agent_id=agent.agent_id,
                agent_name=agent.definition.name,
                town=agent.definition.town,
                old_opinion=before,
                new_opinion=opinion,
                round=round_num,
                trigger=OpinionTrigger(kind="god_view", headline=clip_text(item.headline, 120)),
                influences=[
                    InfluenceRef(
                        kind="god_view", ref=ref, weight=1.0, note=clip_text(item.headline, 120)
                    )
                ],
                reason=clip_text(answer["reasoning"], 160) or None,
                delta_confidence=opinion.confidence - before.confidence if before else None,
            )
        )

    async def _ask_again(
        self, agent: AgentState, item: Headline, opinion: Opinion, choices: list[str]
    ) -> bool:
        ctx = self.ctx
        result = await ctx.call(
            prior={
                "phase": "opinion",
                "stance": opinion.candidate,
                "confidence": opinion.confidence,
                "reasoning": opinion.reasoning,
                "reason": opinion.reasoning,
                "influences": [],
            },
            system_prompt=ctx.system_prompt(agent),
            messages=[
                {
                    "role": "user",
                    "content": (
                        f"This has just reached you:\n\n{item.description}\n\n"
                        f"Your first thought was: {opinion.reasoning}\n\n"
                        f"The question is still: {ctx.scenario.question} Where does this leave "
                        "you? It is fine if it leaves you where you were. Use the FormOpinion tool."
                    ),
                }
            ],
            tools=ctx.opinion_tool(choices),
            max_tokens=700,
            model=agent.definition.model,
        )
        if result.get("stop_reason") == "error":
            logger.error("No opinion from %s: %s", agent.agent_id, result.get("error"))
            agent.state = CivicAgentState.ERROR
            return False
        used = result.get("tool_use") or {}
        if used.get("name") != "FormOpinion":
            return False
        ctx.take_down(opinion, used.get("input") or {}, choices)
        return True
