"""
Decision day: who votes when, what goes in the box, and the count.

A resident whose own story says they cannot vote is never given a ballot,
never rolled for turnout and never counted. On the day, the record notes what
they would have chosen, and says that that is what it is.
"""

from __future__ import annotations

from backend.core.types import (
    AgentSpeechEvent,
    AgentState,
    BallotCastEvent,
    CivicAgentState,
    ElectionResultEvent,
)

from . import constants as C
from . import prompts, tally
from .context import Context


def _done(agent: AgentState) -> bool:
    """Whether the day of the vote is already behind them, ballot or no ballot."""
    return agent.ballot is not None or any(m.kind == "ballot" for m in agent.memory_records)


def _reached(agent: AgentState) -> bool:
    """Nobody needs a model to vote: whoever has ever said where they stand can,
    also in an hour when no words were to be had for them."""
    return agent.state != CivicAgentState.ERROR or agent.current_opinion is not None


class Polls:
    def __init__(self, ctx: Context) -> None:
        self.ctx = ctx

    async def beat(
        self, town: str, agents: list[AgentState], round_num: int, beat: str | None
    ) -> tuple[list[str], dict[str, str | None]]:
        """A share of the town goes on each beat; the evening, or a one-day
        plan, takes everyone who is left. Returns (who voted, and what those
        who cannot would have chosen)."""
        pending = [a for a in agents if _reached(a) and not _done(a)]
        share = C.VOTE_SHARES.get(beat or "")
        if share is not None:
            rng = self.ctx.rng(f"vote:{beat}", town, round_num)
            order = sorted(sorted(pending, key=lambda a: a.agent_id), key=lambda a: rng.random())
            pending = order[: max(1, round(len(agents) * share))]
        voted, spoken_for = [], {}
        for agent in pending:
            if agent.definition.can_vote:
                await self._vote(agent, town, round_num)
                voted.append(agent.agent_id)
            else:
                spoken_for[agent.agent_id] = await self._stand_by(agent, town, round_num)
            agent.state = CivicAgentState.DECIDED
        return voted, spoken_for

    async def _vote(self, agent: AgentState, town: str, round_num: int) -> None:
        ctx = self.ctx
        rng = ctx.rng(f"ballot:{agent.agent_id}", town, round_num)
        ballot = ctx.model.ballot(agent, rng, round_num)
        ballot.reason = ctx.accounts.ballot_reason(
            agent, ballot.option, ballot.how, ctx.seed(round_num)
        )
        agent.ballot = ballot
        done = f"you voted for {ctx.label(ballot.option)}" if ballot.option else "you did not vote"
        agent.remember(
            "ballot", round_num, f"{prompts.when(ctx.spec)}: {done}. {ballot.reason}", salience=0.6
        )
        await ctx.bus.publish(
            BallotCastEvent(
                agent_id=agent.agent_id,
                agent_name=agent.definition.name,
                town=town,
                option=ballot.option,
                confidence=ballot.confidence,
                reason=ballot.reason,
                round=round_num,
            )
        )

    async def _stand_by(self, agent: AgentState, town: str, round_num: int) -> str | None:
        """The day of the vote, for someone who cannot cast one."""
        ctx = self.ctx
        agent.would_have_chosen = ctx.model.choice(agent)[0]
        chosen = ctx.label(agent.would_have_chosen) if agent.would_have_chosen else "nobody yet"
        agent.remember(
            "ballot",
            round_num,
            f"{prompts.when(ctx.spec)}: the town voted. You could not. You would have chosen {chosen}.",
            salience=0.7,
        )
        line = ctx.accounts.thought(agent, "outside", ctx.seed(round_num))
        if line:
            await ctx.bus.publish(
                AgentSpeechEvent(
                    agent_id=agent.agent_id,
                    agent_name=agent.definition.name,
                    town=town,
                    text=line,
                    location=agent.current_location,
                    move="outside",
                )
            )
        return agent.would_have_chosen

    async def announce(self, town: str, agents: list[AgentState], spec) -> None:
        await self.ctx.bus.publish(
            ElectionResultEvent(
                town=town,
                per_town={town: tally.election(self.ctx.scenario, agents)},
                district=None,
                round=spec.round,
                day=spec.day,
                date=spec.date,
            )
        )
