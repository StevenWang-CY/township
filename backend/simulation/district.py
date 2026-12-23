"""What the towns add up to: the district's opinions, its vote, who moved."""

from __future__ import annotations

from collections import Counter

from backend.core.types import AgentState, DistrictSummary, TownSummary

from . import tally

#: An issue a town names this often is on its mind.
_ON_ITS_MIND = 0.3
#: The share of towns that makes it common ground across the district.
_MOST_TOWNS = 0.7


def election_of(per_town: dict[str, dict]) -> dict:
    """The towns' counts added together. Opinions are never added to votes: a
    town where nobody got to vote counts for nothing beside those that did."""
    votes: Counter[str] = Counter()
    eligible = abstained = voted = 0
    mode = _mode(per_town)
    for town in per_town.values():
        if town["mode"] == mode:
            votes.update({option: int(n) for option, n in town["tally"].items()})
        eligible += int(town.get("eligible", 0))
        abstained += int(town.get("abstained", 0))
        voted += round(town.get("turnout", 0.0) * town.get("eligible", 0))
    out = {
        "tally": dict(votes),
        **tally.finish(dict(votes)),
        "turnout": round(voted / eligible, 4) if eligible else 0.0,
        "abstained": abstained,
        "eligible": eligible,
    }
    outside = [row for town in per_town.values() for row in town.get("cannot_vote", [])]
    if outside:
        out["cannot_vote"] = outside
    return out


def _mode(per_town: dict[str, dict]) -> str:
    voted = any(town["mode"] == "ballots" for town in per_town.values())
    return "ballots" if voted else "straw_poll"


def swing_residents(scenario, states: dict[str, list[AgentState]], limit: int = 12) -> list[dict]:
    """The residents who ended somewhere other than where they began: those who
    crossed from one option to another first, latest first."""
    rows = []
    for town, agents in states.items():
        for a in agents:
            if len(a.opinions) < 2 or a.opinions[0].candidate == a.opinions[-1].candidate:
                continue
            first, last = a.opinions[0].candidate, a.opinions[-1].candidate
            rows.append(
                {
                    "agent_id": a.agent_id,
                    "name": a.definition.name,
                    "town": town,
                    "from": first,
                    "to": last,
                    "round": next(o.round_number for o in a.opinions if o.candidate == last),
                    "kind": "decided" if first == scenario.undecided_id else "switched",
                }
            )
    rows.sort(key=lambda row: (row["kind"] != "switched", -row["round"], row["agent_id"]))
    return rows[:limit]


def cross_town_themes(states: dict[str, list[AgentState]], limit: int = 5) -> list[str]:
    """What people of different towns talked about, most often first."""
    home = {a.agent_id: a.definition.town for agents in states.values() for a in agents}
    talks = {
        c.id: c.topic
        for agents in states.values()
        for a in agents
        for c in a.conversations
        if c.matter and len({home.get(i) for i in c.agents}) > 1
    }
    counts = Counter(talks.values())
    return [topic for topic, _ in sorted(counts.items(), key=lambda kv: (-kv[1], kv[0]))[:limit]]


def summarize(
    scenario,
    summaries: dict[str, TownSummary],
    states: dict[str, list[AgentState]],
    cost: float,
) -> DistrictSummary:
    opinions: Counter[str] = Counter()
    issues: dict[str, dict[str, float]] = {}
    for town, summary in summaries.items():
        opinions.update(summary.opinion_distribution)
        issues[town] = {row["issue"]: row["importance"] for row in summary.top_issues}
    residents = sum(opinions.values())
    # Every stance appears, even at zero.
    prediction = dict.fromkeys(scenario.valid_stance_ids, 0.0)
    if residents:
        prediction.update({s: round(n / residents * 100, 1) for s, n in opinions.items()})
    else:
        prediction[scenario.undecided_id] = 100
    per_town = {town: s.election for town, s in summaries.items() if s.election}
    return DistrictSummary(
        by_town=summaries,
        consensus_zones=_common_ground(issues),
        fault_lines=_fault_lines(issues),
        prediction=prediction,
        total_agents=residents,
        total_conversations=sum(s.total_conversations for s in summaries.values()),
        total_cost=cost,
        failed_agents=sum(s.failed_agents for s in summaries.values()),
        election={
            "mode": _mode(per_town),
            "per_town": per_town,
            "district": election_of(per_town),
            "swing_residents": swing_residents(scenario, states),
        }
        if per_town
        else None,
        cross_town_themes=cross_town_themes(states),
    )


def _common_ground(issues: dict[str, dict[str, float]]) -> list[str]:
    """Issues most towns have on their minds."""
    towns = Counter(
        i for rows in issues.values() for i, share in rows.items() if share >= _ON_ITS_MIND
    )
    return [i for i, n in towns.items() if n / max(1, len(issues)) >= _MOST_TOWNS]


def _fault_lines(issues: dict[str, dict[str, float]], limit: int = 5) -> list[str]:
    """Issues that matter very differently from one town to the next."""
    if len(issues) < 2:
        return []
    spread = {}
    for issue in sorted({i for rows in issues.values() for i in rows}):
        shares = [rows.get(issue, 0.0) for rows in issues.values()]
        mean = sum(shares) / len(shares)
        spread[issue] = sum((s - mean) ** 2 for s in shares) / len(shares)
    return sorted(spread, key=lambda i: -spread[i])[:limit]
