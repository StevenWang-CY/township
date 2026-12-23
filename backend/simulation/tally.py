"""
Counting: what a town adds up to, as plain functions of its residents.

Nothing here moves anyone. Residents who cannot vote are in every count of
opinion and in no count of votes.
"""

from __future__ import annotations

from collections import Counter

from backend.community.typeset import typeset
from backend.core.names import known_as
from backend.core.places import place_phrase
from backend.core.types import AgentState, CivicAgentState, TownSummary


def opinions(scenario, agents: list[AgentState]) -> dict[str, int]:
    """Residents per stance, with every stance present even at zero."""
    counts = dict.fromkeys(scenario.valid_stance_ids, 0)
    for a in agents:
        stance = a.current_opinion.candidate if a.current_opinion else scenario.undecided_id
        counts[stance] = counts.get(stance, 0) + 1
    return counts


def by_tier(scenario, agents: list[AgentState]) -> dict[str, dict[str, int]]:
    """Stance counts per tier, so voices stay separable from the background."""
    tiers = sorted({a.definition.tier for a in agents}, reverse=True)
    return {t: opinions(scenario, [a for a in agents if a.definition.tier == t]) for t in tiers}


def finish(votes: dict[str, int]) -> dict:
    """Winner and margin of a tally."""
    ranked = sorted(votes.values(), reverse=True)
    top = ranked[0] if ranked else 0
    second = ranked[1] if len(ranked) > 1 else 0
    leaders = [o for o, n in votes.items() if n == top and top > 0]
    cast = sum(votes.values())
    return {
        "winner": leaders[0] if len(leaders) == 1 else None,
        "margin": top - second,
        "margin_pct": round((top - second) / cast, 4) if cast else 0.0,
    }


def election(scenario, agents: list[AgentState]) -> dict:
    """The ballots when any were cast, else the standing straw poll. Residents
    who cannot vote are named beside it, with what they would have chosen."""
    voters = [a for a in agents if a.definition.can_vote]
    voted = [a for a in voters if a.ballot is not None]
    outside = [a for a in agents if not a.definition.can_vote]
    votes = dict.fromkeys(scenario.option_ids, 0)
    if voted:
        for a in voted:
            if a.ballot.option in votes:
                votes[a.ballot.option] += 1
        cast = sum(votes.values())
        out = {
            "mode": "ballots",
            "tally": votes,
            "turnout": round(cast / len(voters), 4),
            "undecided": 0,
            "abstained": len(voted) - cast,
            # Everyone who could have, reached or not: the count that was
            # announced is still the count the morning after.
            "eligible": len(voters),
        }
    else:
        counts = opinions(scenario, voters)
        votes = {o: counts[o] for o in votes}
        out = {
            "mode": "straw_poll",
            "tally": votes,
            "turnout": 0.0,
            "undecided": counts[scenario.undecided_id],
            "abstained": 0,
            "eligible": len(voters),
        }
    out.update(finish(out["tally"]))
    if outside:
        out["cannot_vote"] = [
            {
                "agent_id": a.agent_id,
                "name": a.definition.name,
                "would_have_chosen": a.would_have_chosen,
            }
            for a in outside
        ]
    return out


def notable_conversations(
    agents: list[AgentState], names: dict[str, str], limit: int = 3
) -> list[str]:
    """The conversations that moved people most, one line each. ``names`` is
    everybody's, because some of them were visiting."""
    moved: Counter[str] = Counter()
    records = {}
    for a in agents:
        records.update({c.id: c for c in a.conversations if c.id})
        for e in a.beliefs.ledger if a.beliefs else []:
            if e.kind == "conversation" and ":" in e.ref:
                moved[e.ref.split(":", 1)[1]] += abs(e.delta)
    out = []
    for cid, total in sorted(moved.items(), key=lambda kv: (-kv[1], kv[0])):
        record = records.get(cid)
        if record is None or total <= 0:
            continue
        who = " & ".join(known_as(names.get(i, i)) for i in record.agents)
        out.append(typeset(f"{who} {place_phrase(record.location)}: {record.topic}"))
        if len(out) == limit:
            break
    return out


def common_ground(model, agents: list[AgentState], share: float = 0.7) -> list[str]:
    """Issues most residents rank among their top concerns right now."""
    counts: Counter[str] = Counter()
    asked = [a for a in agents if a.current_opinion]
    for a in asked:
        counts.update({model.match_issue(t) for t in a.current_opinion.top_issues} - {None})
    rows = sorted(counts.items(), key=lambda kv: (-kv[1], kv[0]))
    return [model.issue_label(i) for i, n in rows if n / len(asked) >= share][:5] if asked else []


def town_summary(
    ctx, town: str, agents: list[AgentState], conversations: int, rounds: int
) -> TownSummary:
    scenario = ctx.scenario
    issues: Counter[str] = Counter()
    cards = []
    for a in agents:
        final = a.current_opinion
        issues.update(final.top_issues if final else [])
        cards.append(
            {
                "agent_id": a.agent_id,
                "name": a.definition.name,
                "occupation": a.definition.occupation,
                "can_vote": a.definition.can_vote,
                "final_candidate": final.candidate if final else scenario.undecided_id,
                "final_confidence": final.confidence if final else 0,
                "final_reasoning": final.reasoning if final else "",
                "opinion_trajectory": [
                    {"candidate": o.candidate, "confidence": o.confidence, "round": o.round_number}
                    for o in a.opinions
                ],
                "total_memories": len(a.memories),
                "total_conversations": len(a.conversations),
            }
        )
    total = len(agents) or 1
    return TownSummary(
        town=town,
        opinion_distribution=opinions(scenario, agents),
        top_issues=[
            {"issue": issue, "importance": round(n / total, 2)}
            for issue, n in sorted(issues.items(), key=lambda kv: (-kv[1], kv[0]))[:10]
        ],
        agent_summaries=cards,
        total_conversations=conversations,
        rounds_completed=rounds,
        failed_agents=sum(a.state == CivicAgentState.ERROR for a in agents),
        election=election(scenario, agents),
        notable_conversations=notable_conversations(agents, ctx.names),
        consensus_points=common_ground(ctx.model, agents),
        by_tier=by_tier(scenario, agents),
    )
