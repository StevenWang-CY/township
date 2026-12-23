"""
Read-outs: the moments a resident says where they stand.

The ledger always has the last word on what is possible. A neighbor's
opinion is its read-out. A voice is asked, but may only name a stance its own
reasons have brought within reach; if that is still the one it held, it is
asked why what it heard has not moved it. Either way the causes on record are
the pushes that did it, first cause first.
"""

from __future__ import annotations

import logging
import re

from backend.community.typeset import typeset
from backend.core.types import (
    AgentState,
    CivicAgentState,
    InfluenceRef,
    Opinion,
    OpinionChangedEvent,
    OpinionTrigger,
)

from . import attribution, prompts, threads
from . import constants as C
from .context import Context
from .live import clip_text

logger = logging.getLogger(__name__)

#: A neighbor is news again when their confidence has shifted this much.
_SWING = 10
_NOTICEABLE = 3


def first_sentence(text: str, limit: int = 160) -> str:
    text = (text or "").strip()
    return clip_text(re.split(r"(?<=[.!?])\s+", text, maxsplit=1)[0], limit) if text else ""


class Opinions:
    def __init__(self, ctx: Context) -> None:
        self.ctx = ctx
        # How often a model's stated stance and the ledger's read-out differed.
        self.divergence = {"checked": 0, "diverged": 0}

    # ── Where everyone starts ────────────────────────────────────────────

    async def seed_all(self, agents: list[AgentState], round_num: int) -> None:
        await self.ctx.each(agents, [self._seed(a, round_num) for a in agents])

    async def _seed(self, agent: AgentState, round_num: int) -> None:
        ctx, definition = self.ctx, agent.definition
        agent.state = CivicAgentState.OBSERVING
        ref = ctx.model.persona_ref(definition)
        agent.beliefs = ctx.model.seed(
            definition, ctx.rng(f"seed:{agent.agent_id}", definition.town, round_num)
        )
        # The declared lean is authored, so it is where they start.
        ctx.model.adopt_stance(
            agent.beliefs,
            definition.initial_lean,
            round_num,
            ref,
            note="where I start from",
            soft=definition.tier != "voice" and agent.beliefs.traits["party_loyalty"] < 0.2,
        )
        r = ctx.model.readout(agent.beliefs)
        undecided = r.stance == ctx.scenario.undecided_id
        opinion = Opinion(
            candidate=r.stance,
            confidence=r.confidence,
            reasoning="Starting out undecided." if undecided else f"Leaning {ctx.label(r.stance)}.",
            top_issues=definition.top_concerns[:3],
            round_number=round_num,
        )
        agent.opinions.append(opinion)
        ctx.mind.know(agent)
        opinion.reasoning = ctx.accounts.first_view(agent, undecided, ctx.seed(round_num))
        if definition.tier == "voice" and not await self._ask_where_they_start(agent, opinion):
            agent.state = CivicAgentState.ERROR
            agent.opinions.clear()
            return
        # What they begin with is who they are; everything since eases back to it.
        agent.beliefs.anchor = dict(agent.beliefs.utilities)
        agent.beliefs.last_reflection_round = round_num
        ctx.model.note_readout(agent.beliefs, opinion.candidate)
        agent.remember(
            "seed",
            round_num,
            f"Where you started: {ctx.label(opinion.candidate)}. {opinion.reasoning}",
            refs=[ref],
            salience=0.4,
        )
        agent.state = CivicAgentState.IDLE
        await ctx.bus.publish(
            OpinionChangedEvent(
                agent_id=agent.agent_id,
                agent_name=definition.name,
                town=definition.town,
                old_opinion=None,
                new_opinion=opinion,
                round=round_num,
                trigger=OpinionTrigger(kind="seed"),
                influences=[
                    InfluenceRef(
                        kind="persona",
                        ref=ref,
                        weight=1.0,
                        note=clip_text(definition.top_concerns[0], 120)
                        if definition.top_concerns
                        else "my circumstances",
                    )
                ],
                reason=first_sentence(opinion.reasoning),
            )
        )

    async def _ask_where_they_start(self, agent: AgentState, opinion: Opinion) -> bool:
        """A voice puts its starting point in its own words. It may hedge on the
        lean its author gave it, but not trade it for another."""
        ctx = self.ctx
        order = ctx.option_order(agent)
        undecided = ctx.scenario.undecided_id
        choices = [s for s in [*order, undecided] if s in (opinion.candidate, undecided)]
        said = await self._form(
            agent,
            opinion,
            prompts.seed_message(ctx.scenario, ctx.scenario.build_full_context(order)),
            choices,
            {
                "phase": "seed",
                "stance": opinion.candidate,
                "confidence": opinion.confidence,
                "reasoning": opinion.reasoning,
                "reason": first_sentence(opinion.reasoning),
                "influences": [],
            },
        )
        if said is None:
            return False
        if opinion.candidate != ctx.model.readout(agent.beliefs).stance:
            ref = ctx.model.persona_ref(agent.definition)
            self._go_along(agent, opinion, said, ref, "where I start from")
            if not said.get("reasoning") and not said.get("reason"):
                seed = ctx.seed(opinion.round_number)
                opinion.reasoning = ctx.accounts.first_view(agent, True, seed)
        return True

    def _go_along(
        self, agent: AgentState, opinion: Opinion, said: dict, ref: str, note: str = ""
    ) -> None:
        """A voice has named another stance than its ledger reads. The ledger
        goes with it, and so does the number, unless the voice gave one."""
        model, beliefs = self.ctx.model, agent.beliefs
        model.adopt_stance(beliefs, opinion.candidate, opinion.round_number, ref, note)
        if "confidence" not in said:
            there = beliefs.model_copy(update={"last_top": opinion.candidate})
            opinion.confidence = model.readout(there).confidence

    async def _form(
        self,
        agent: AgentState,
        opinion: Opinion,
        message: str,
        choices: list[str],
        prior: dict,
    ) -> dict | None:
        """One FormOpinion call, taken down on ``opinion``. Returns the answer as
        read, or None when the provider failed."""
        ctx = self.ctx
        result = await ctx.call(
            prior=prior,
            system_prompt=ctx.system_prompt(agent),
            messages=[{"role": "user", "content": message}],
            tools=ctx.opinion_tool(choices),
            max_tokens=1600,
            model=agent.definition.model,
        )
        if result.get("stop_reason") == "error":
            logger.error("No opinion from %s: %s", agent.agent_id, result.get("error"))
            return None
        return ctx.take_down(opinion, ctx.answer_in(result), choices)

    # ── Every read-out after that ────────────────────────────────────────

    async def read_all(
        self, agents: list[AgentState], round_num: int, days_left: float, *, reflect: bool = False
    ) -> None:
        """Ask everyone still free to change their mind (a ballot ends that)."""
        rows = [a for a in agents if a.ballot is None and a.beliefs is not None]
        rows = [a for a in rows if a.state != CivicAgentState.ERROR]
        for agent in rows:
            if days_left <= C.LATE_DECIDER_WINDOW:
                rng = self.ctx.rng(f"deadline:{agent.agent_id}", agent.definition.town, round_num)
                self.ctx.model.deadline_nudge(agent.beliefs, round_num, rng, days_left)
        await self.ctx.each(rows, [self._read(a, round_num, reflect) for a in rows])

    async def _read(self, agent: AgentState, round_num: int, reflect: bool) -> None:
        ctx = self.ctx
        before, beliefs = agent.current_opinion, agent.beliefs
        since = beliefs.last_reflection_round + 1
        r = ctx.model.readout(beliefs)
        held = before.candidate if before else ctx.scenario.undecided_id
        causes = attribution.from_ledger(agent, ctx.model, since, r.stance, held)
        opinion = Opinion(
            candidate=r.stance,
            confidence=r.confidence,
            reasoning="",
            top_issues=agent.definition.top_concerns[:3],
            round_number=round_num,
        )
        opinion.reasoning = reason = self._why(agent, opinion, causes)
        voice = agent.definition.tier == "voice"
        if voice:
            agent.state = CivicAgentState.REFLECTING
            answered = await self._ask_where_they_are(agent, opinion, causes, since, reflect)
            if answered is None:
                agent.state = CivicAgentState.ERROR
                return
            causes, reason = answered
            agent.state = CivicAgentState.IDLE
        beliefs.last_reflection_round = round_num
        ctx.model.note_readout(beliefs, opinion.candidate)
        changed = opinion.candidate != held
        swing = opinion.confidence - before.confidence if before else None
        if before and not changed:
            if not voice and abs(swing) < _SWING:
                return
            if swing <= -_NOTICEABLE:
                # What shook them comes first, as it does in the reason.
                causes = sorted(causes, key=lambda cause: cause.direction == "toward")
        against = None if changed else attribution.held_against(agent, ctx.model, since)
        agent.opinions.append(opinion)
        if changed:
            threads.after_a_change(ctx.mind, agent, round_num)
        agent.remember(
            "reflection",
            round_num,
            f"{prompts.when(ctx.spec)}: {ctx.label(opinion.candidate)}, "
            f"{opinion.confidence}% sure. {reason}",
            salience=0.5,
        )
        await ctx.bus.publish(
            OpinionChangedEvent(
                agent_id=agent.agent_id,
                agent_name=agent.definition.name,
                town=agent.definition.town,
                old_opinion=before,
                new_opinion=opinion,
                round=round_num,
                trigger=OpinionTrigger(kind="reflection")
                if reflect and not changed
                else ctx.trigger(causes, agent),
                influences=causes,
                reason=clip_text(reason, 200),
                delta_confidence=swing,
                held_against=against,
            )
        )

    def _why(self, agent: AgentState, opinion: Opinion, causes: list[InfluenceRef]) -> str:
        """The engine's own reason for an opinion, beside the one held before it."""
        before, seed = agent.current_opinion, self.ctx.seed(opinion.round_number)
        situation, cause = self._situation(before, opinion, causes)
        return self.ctx.accounts.reason(agent, opinion.candidate, situation, cause, seed)

    def _situation(
        self, before: Opinion | None, now: Opinion, causes: list[InfluenceRef]
    ) -> tuple[str, InfluenceRef | None]:
        """What has become of their view, and the cause that goes with it. Which
        way it went is what the number says, whatever they were told. Only when
        that has hardly moved do the causes say it."""
        undecided = self.ctx.scenario.undecided_id
        held = before.candidate if before else undecided
        first = causes[0] if causes else None
        if held != now.candidate:
            if held == undecided:
                return "settled", first
            return "wavering" if now.candidate == undecided else "switched", first
        swing = now.confidence - (before.confidence if before else 0)
        if now.candidate == undecided:
            # For them the number is how near they are to deciding.
            return "closer" if swing > 0 else "unsure", None
        if abs(swing) >= _NOTICEABLE:
            way = "toward" if swing > 0 else "away"
        else:
            way = first.direction if first else "toward"
        cause = next((c for c in causes if c.direction == way), None)
        return "firmer" if way == "toward" else "shaken", cause

    async def _ask_where_they_are(
        self,
        agent: AgentState,
        opinion: Opinion,
        causes: list[InfluenceRef],
        since: int,
        reflect: bool,
    ) -> tuple[list[InfluenceRef], str] | None:
        """A voice says where it stands, within reach of its own ledger. Fills
        in ``opinion`` and returns (causes, one-line reason)."""
        ctx, round_num = self.ctx, opinion.round_number
        held = agent.current_opinion.candidate if agent.current_opinion else opinion.candidate
        order = [*ctx.option_order(agent), ctx.scenario.undecided_id]
        reach = ctx.model.reachable_stances(agent.beliefs, held)
        choices = [s for s in order if s in reach]
        question = threads.open_question(agent)
        asked = ctx.library.get(question.argument_id) if question else None
        own_words = ctx.accounts.reasoning(
            agent, opinion.reasoning, opinion.candidate, ctx.seed(round_num)
        )
        digest = attribution.build_digest(
            agent,
            since,
            ctx.model,
            round_num,
            option_order=order[:-1],
            open_question=f"{ctx.names.get(question.other, 'Someone')}: “{asked.claim}”"
            if asked
            else None,
        )
        ledger_stance = opinion.candidate
        said = await self._form(
            agent,
            opinion,
            prompts.readout_message(
                ctx.scenario,
                digest,
                moment=prompts.when(ctx.spec),
                to_go=prompts.days_to_go(ctx.scenario, ctx.spec),
                reflect=reflect,
                choices=choices,
                current=held,
            ),
            choices,
            {
                "phase": "opinion",
                "stance": opinion.candidate,
                "confidence": opinion.confidence,
                "reasoning": own_words,
                "reason": opinion.reasoning,
                "influences": [c.model_dump(exclude_none=True) for c in causes],
            },
        )
        if said is None:
            return None
        self.divergence["checked"] += 1
        if opinion.candidate != ledger_stance:
            self.divergence["diverged"] += 1
            self._go_along(agent, opinion, said, f"reflection:r{round_num}")
        cited, _ = attribution.validate_influences(
            said.get("influences"), agent, ctx.model, since, opinion.candidate, held
        )
        if said.get("reasoning") or said.get("reason"):
            reason = typeset(said.get("reason", "")) or first_sentence(opinion.reasoning)
        else:
            # It did not say why, so the engine does.
            reason = self._why(agent, opinion, cited)
            opinion.reasoning = ctx.accounts.reasoning(
                agent, reason, opinion.candidate, ctx.seed(round_num)
            )
        return cited, first_sentence(reason, 200) if len(reason) > 200 else reason
