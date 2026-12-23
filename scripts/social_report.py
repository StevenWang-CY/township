#!/usr/bin/env python3
"""Is the town still a town? Measure how people meet, talk and change their
minds, and hold every number to a range.

    python3 scripts/social_report.py                   # both scenarios, six seeds
    python3 scripts/social_report.py millbrook-budget --seeds 3
    python3 scripts/social_report.py --neutral         # also: is it even-handed?

Everything runs offline on the mock. A change to a constant in
``backend/simulation/constants.py`` that takes a row out of its range on
either scenario does not ship, however well the scenes read. The ranges are
design targets for a town worth watching. They are not estimates of how any
electorate behaves.
"""

from __future__ import annotations

import argparse
import asyncio
import hashlib
import statistics as stats
import sys
from collections import Counter, defaultdict
from collections.abc import Callable
from pathlib import Path

REPO = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(REPO))

from backend.core.event_bus import EventBus  # noqa: E402
from backend.core.scenario import Scenario, load_scenario  # noqa: E402
from backend.providers.mock import MockProvider  # noqa: E402
from backend.simulation.arguments import ArgumentLibrary, headline_push, imbalances  # noqa: E402
from backend.simulation.influence import InfluenceModel  # noqa: E402
from backend.simulation.orchestrator import SimulationOrchestrator  # noqa: E402

SCENARIOS = ("nj11-2026", "millbrook-budget")

Range = tuple[float, float]
#: What is measured, and the range it has to stay in: (NJ-11, Millbrook).
ACCEPT: dict[str, tuple[Range, Range]] = {
    "talks per town-beat": ((3, 5), (3, 5)),
    "talks with 3-4 people (%)": ((35, 48), (35, 48)),
    "everyone already there (%)": ((55, 100), (55, 100)),
    "beats a voice spends talking (%)": ((50, 75), (50, 75)),
    "distinct partners per voice": ((15, 99), (10, 99)),
    "most meetings by one pair": ((0, 12), (0, 6)),
    "same matter again, same pair (%)": ((0, 10), (0, 10)),
    "talk across sides, relative to chance": ((0.65, 0.90), (0.65, 0.90)),
    "changes of mind": ((45, 70), (10, 22)),
    "... first cause is a conversation (%)": ((75, 100), (75, 100)),
    "... with no cause": ((0, 0), (0, 0)),
    "... on the busiest day (%)": ((0, 35), (0, 35)),
    "never moved (%)": ((55, 75), (55, 75)),
    "crossed to another option (%)": ((3, 10), (3, 10)),
    "flickers per 100 residents": ((0, 15), (0, 15)),
    "listener moves / speaker moves": ((1.3, 2.3), (1.3, 2.3)),
    "open questions per town-day": ((0.4, 1.0), (0.4, 1.0)),
    "... answered in the end (%)": ((45, 100), (45, 100)),
    "quarrels per town-week": ((1.0, 2.5), (1.0, 2.5)),
    "... made up (%)": ((60, 100), (60, 100)),
    "heard the other side and stayed (%)": ((15, 35), (15, 35)),
    "errands carried out (%)": ((60, 100), (60, 100)),
    "model calls for talk per beat": ((0, 28.2), (0, 7.6)),
    "neighbor lines sent to the model": ((0, 0), (0, 0)),
}
#: Headlines off, the leader may gain this many points on the runner-up.
MOST_AMPLIFICATION = 5.0
#: A leaning model may leave this many more voices where it leans.
MOST_DRAG = 1.5


# ── Running ────────────────────────────────────────────────────────────────


class Counting(MockProvider):
    """The mock, keeping count of who it was asked to speak for."""

    def __init__(self, scenario: Scenario) -> None:
        super().__init__()
        self._delay = 0.0
        self._neighbors = tuple(
            d.system_prompt for rows in scenario.agents.values() for d in rows if d.tier != "voice"
        )
        self.asked: Counter[str] = Counter()

    async def call_agent(self, system_prompt, messages, tools=None, *args, prior=None, **kwargs):
        self.asked[(prior or {}).get("phase", "other")] += 1
        self.asked["neighbor"] += system_prompt.startswith(self._neighbors)
        return await super().call_agent(
            system_prompt, messages, tools, *args, prior=prior, **kwargs
        )


class Leaning(Counting):
    """A model with a favourite: now and then it says so whenever it is let."""

    favourite = ""
    how_often = 0.12

    async def call_agent(self, system_prompt, messages, tools=None, *args, prior=None, **kwargs):
        result = await super().call_agent(
            system_prompt, messages, tools, *args, prior=prior, **kwargs
        )
        if (prior or {}).get("phase") == "opinion":
            offered = tools[0]["input_schema"]["properties"]["candidate"]["enum"]
            lot = hashlib.sha256(messages[0]["content"].encode()).digest()
            if (
                self.favourite in offered
                and int.from_bytes(lot[:4], "big") / 2**32 < self.how_often
            ):
                result["tool_use"]["input"] |= {"candidate": self.favourite, "confidence": 55}
        return result


class _Unrecorded(SimulationOrchestrator):
    """A run nobody writes down: disk is most of what a campaign costs."""

    def _close_the_day(self, *args, **kwargs) -> None:
        pass

    async def _finalize_run(self, events: list) -> None:
        pass


def run(
    scenario_id: str,
    seed: int = 1,
    *,
    preset: str = "campaign",
    days: int | None = None,
    rounds: int | None = None,
    change: Callable[[Scenario], None] | None = None,
    provider: Callable[[Scenario], MockProvider] = Counting,
) -> SimulationOrchestrator:
    """One campaign. Every draw is seeded with the scenario's id, so another
    seed is the same package under another name."""
    scenario = load_scenario(REPO / "scenarios" / scenario_id)
    if change:
        change(scenario)
    if seed != 1:
        scenario.config.id = f"{scenario_id}#{seed}"
    town = _Unrecorded(provider(scenario), EventBus(), scenario)
    asyncio.run(town.run_full_simulation(rounds, preset=preset, days=days))
    return town


def residents(town: SimulationOrchestrator) -> list:
    return [a for people in town.agent_states.values() for a in people]


def talks(town: SimulationOrchestrator) -> list:
    """Every conversation of a run once, in order."""
    seen = {c.id: c for a in residents(town) for c in a.conversations}
    return sorted(seen.values(), key=lambda c: (c.round_number, c.id))


def _share(count: float, of: float) -> float:
    return 100.0 * count / of if of else 0.0


# ── Measuring ──────────────────────────────────────────────────────────────


def measure(town: SimulationOrchestrator) -> dict[str, float]:
    people = residents(town)
    met = talks(town)
    changes = [
        e
        for e in town._last_run_events
        if e.type == "opinion_changed"
        and e.old_opinion
        and e.old_opinion.candidate != e.new_opinion.candidate
    ]
    out = _meetings(town, people, met)
    out.update(_changes(town, people, changes))
    out["listener moves / speaker moves"] = _listeners(people, met)
    out.update(_unfinished(town, people))
    outcomes = Counter(o for c in met for o in c.outcomes.values())
    out["heard the other side and stayed (%)"] = _share(outcomes["held"], outcomes.total())
    beats = len({c.round_number for c in met})
    out["model calls for talk per beat"] = town.client.asked["discuss"] / beats
    out["neighbor lines sent to the model"] = town.client.asked["neighbor"]
    return out


def _meetings(town, people, met) -> dict[str, float]:
    beats = {c.round_number for c in met}
    voices = [a.agent_id for a in people if a.definition.tier == "voice"]
    talked, partners = Counter(), defaultdict(set)
    pairs, before = Counter(), set()
    again = 0
    for c in met:
        for who in c.agents:
            talked[who] += 1
            partners[who] |= set(c.agents) - {who}
        pair = frozenset(c.agents[:2])
        pairs[pair] += 1
        again += c.kind == "talk" and c.matter is not None and (pair, c.matter) in before
        before.add((pair, c.matter))
    return {
        "talks per town-beat": len(met) / len(beats) / len(town.agent_states),
        "talks with 3-4 people (%)": _share(sum(len(c.agents) > 2 for c in met), len(met)),
        "everyone already there (%)": _share(
            sum(all(stop == c.location for stop in c.stops.values()) for c in met), len(met)
        ),
        "beats a voice spends talking (%)": stats.mean(
            _share(talked[v], len(beats)) for v in voices
        ),
        "distinct partners per voice": stats.median(len(partners[v]) for v in voices),
        "most meetings by one pair": max(pairs.values()),
        "same matter again, same pair (%)": _share(again, len(met)),
        "talk across sides, relative to chance": _mixing(town, people, met),
    }


def _mixing(town, people, met) -> float:
    """How often two decided people who talk disagree, against how often two
    decided people drawn at random from the same town would."""
    undecided = town.scenario.undecided_id
    held = {a.agent_id: [(o.round_number, o.candidate) for o in a.opinions] for a in people}
    home = defaultdict(list)
    for a in people:
        home[a.definition.town].append(a.agent_id)

    def stance(who: str, round_num: int) -> str:
        said = [stance for at, stance in held[who] if at < round_num]
        return said[-1] if said else held[who][0][1]

    across, decided, chance_across, chance_decided = 0, 0, 0.0, 0.0
    for c in met:
        two = [c.partner_stances.get(i, undecided) for i in c.agents[:2]]
        if undecided not in two:
            decided += 1
            across += two[0] != two[1]
        counts = Counter(stance(i, c.round_number) for i in home[c.town])
        del counts[undecided]
        n = counts.total()
        same = sum(k * (k - 1) for k in counts.values())
        chance_across += n * (n - 1) - same
        chance_decided += n * (n - 1)
    return (across / decided) / (chance_across / chance_decided) if decided else 0.0


def _changes(town, people, changes) -> dict[str, float]:
    undecided = town.scenario.undecided_id
    day_of = {spec.round: spec.day for spec in town.plan}
    days = Counter(day_of[e.round] for e in changes)
    moved = {e.agent_id for e in changes}
    crossed = flickers = 0
    for a in people:
        path = [a.opinions[0].candidate] if a.opinions else []
        for opinion in a.opinions[1:]:
            if opinion.candidate != path[-1]:
                path.append(opinion.candidate)
        crossed += len(set(path) - {undecided}) > 1
        flickers += sum(x == z for x, z in zip(path, path[2:], strict=False))
    first = Counter(e.influences[0].kind if e.influences else None for e in changes)
    return {
        "changes of mind": len(changes),
        "... first cause is a conversation (%)": _share(first["conversation"], len(changes)),
        "... with no cause": first[None],
        "... on the busiest day (%)": _share(max(days.values(), default=0), len(changes)),
        "never moved (%)": _share(len(people) - len(moved), len(people)),
        "crossed to another option (%)": _share(crossed, len(people)),
        "flickers per 100 residents": _share(flickers, len(people)),
    }


def _listeners(people, met) -> float:
    """In groups: how far the ones only listening were pushed, against the two
    doing the talking."""
    pushed = defaultdict(float)
    for a in people:
        for entry in a.beliefs.ledger:
            if entry.kind == "conversation":
                pushed[(a.agent_id, entry.ref.removeprefix("conv:"))] += abs(entry.delta)
    rows = defaultdict(list)
    for c in met:
        for who in c.agents if len(c.agents) > 2 else []:
            rows[c.roles[who] == "listener"].append(pushed[(who, c.id)])
    return stats.mean(rows[True]) / stats.mean(rows[False]) if rows[True] else 0.0


def _unfinished(town, people) -> dict[str, float]:
    threads = [t for a in people for t in a.threads]
    days = len({spec.day for spec in town.plan if "converse" in spec.phases}) or 1
    towns = len(town.agent_states)
    questions = [t for t in threads if t.kind == "unanswered"]
    quarrels = [t for t in threads if t.kind == "quarrel"]
    errands = [t for t in threads if t.ref.startswith("goal:") and t.status != "open"]
    return {
        "open questions per town-day": len(questions) / towns / days,
        "... answered in the end (%)": _share(
            sum(t.helper_id is not None for t in questions), len(questions)
        ),
        "quarrels per town-week": len(quarrels) / towns / days * 7,
        "... made up (%)": _share(sum(t.status == "repaired" for t in quarrels), len(quarrels)),
        "errands carried out (%)": _share(sum(t.status == "done" for t in errands), len(errands)),
    }


# ── Even-handedness ────────────────────────────────────────────────────────


def swap(a: str, b: str) -> Callable[[Scenario], None]:
    """Give option ``a`` everything ``b`` owns and the other way round: what it
    stands for, its arguments, its supporters, what the headlines do to it."""
    trade = {a: b, b: a}

    def renamed(argument_id: str) -> str:
        option, _, name = argument_id.partition(".")
        return f"{trade.get(option, option)}.{name}"

    def change(scenario: Scenario) -> None:
        one, two = (next(o for o in scenario.config.options if o.id == x) for x in (a, b))
        one.group, two.group = two.group, one.group
        data = scenario.options_data
        for key in ("alignment", "positions", "tradeoffs", "arguments"):
            data[a][key], data[b][key] = data[b].get(key, []), data[a].get(key, [])
        for option in data.values():
            for row in option.get("arguments", []):
                answers = row.get("answers") or {}
                row["answers"] = {renamed(k): v for k, v in answers.items()}
        for rows in scenario.agents.values():
            for definition in rows:
                lean = definition.initial_lean
                definition.initial_lean = trade.get(lean, lean)
                says = definition.says
                says.arguments = {renamed(k): v for k, v in says.arguments.items()}
                for errand in says.errands.values():
                    errand.about = renamed(errand.about) if errand.about else None
        for item in scenario.config.news:
            for effect in item.effects:
                effect.option = trade.get(effect.option, effect.option)
        for event in scenario.config.campaign.events if scenario.config.campaign else []:
            if event.effect and event.effect.option:
                event.effect.option = trade.get(event.effect.option, event.effect.option)

    return change


def headlines_off(scenario: Scenario) -> None:
    for item in scenario.config.news:
        item.effects.clear()
        item.neutral = True


def standing(town: SimulationOrchestrator, *, first: bool = False, voices: bool = False) -> Counter:
    """Residents per stance, at the end of a run or at its start."""
    people = [a for a in residents(town) if a.definition.tier == "voice" or not voices]
    return Counter((a.opinions[0] if first else a.opinions[-1]).candidate for a in people)


def amplification(scenario_id: str, seeds: int) -> tuple[str, str, float]:
    """With no headlines at all, how much further ahead of the runner-up does
    whoever started ahead get? Returns (leader, runner-up, points gained)."""
    runs = [run(scenario_id, s, change=headlines_off) for s in range(1, seeds + 1)]
    begins, ends = Counter(), Counter()
    for town in runs:
        begins += standing(town, first=True)
        ends += standing(town)
    ranked = [o for o, _ in begins.most_common() if o in runs[0].scenario.option_ids]
    one, two = ranked[:2]

    def lead(c: Counter) -> float:
        return _share(c[one], c[one] + c[two])

    return one, two, lead(ends) - lead(begins)


def drag(scenario_id: str, option: str, seeds: int) -> float:
    """How many more voices end on ``option`` when the model leans to it."""

    def leaning(scenario: Scenario) -> Leaning:
        model = Leaning(scenario)
        model.favourite = option
        return model

    plain = [standing(run(scenario_id, s), voices=True)[option] for s in range(1, seeds + 1)]
    pulled = [
        standing(run(scenario_id, s, provider=leaning), voices=True)[option]
        for s in range(1, seeds + 1)
    ]
    return stats.mean(pulled) - stats.mean(plain)


# ── Reporting ──────────────────────────────────────────────────────────────


def table(scenario_ids: list[str], seeds: int) -> bool:
    """Print every row for every scenario. True when all of them are in range."""
    rows = {s: [measure(run(s, n)) for n in range(1, seeds + 1)] for s in scenario_ids}
    print(f"{'':42}" + "".join(f"{s:>34}" for s in scenario_ids))
    fine = True
    for name, ranges in ACCEPT.items():
        cells = []
        for scenario_id in scenario_ids:
            values = [row[name] for row in rows[scenario_id]]
            low, high = ranges[SCENARIOS.index(scenario_id)]
            mean = stats.mean(values)
            ok = low <= round(mean, 2) <= high
            fine &= ok
            goal = f"{low:g}-{high:g}" if high < 99 else f"at least {low:g}"
            cells.append(
                f"{mean:7.2f} ± {stats.pstdev(values):4.1f}  {goal:>12} {'  ' if ok else '✗ '}"
            )
        print(f"{name:42}" + "".join(f"{cell:>34}" for cell in cells))
    return fine


def even_handed(scenario_ids: list[str], seeds: int) -> bool:
    fine = True
    for scenario_id in scenario_ids:
        scenario = load_scenario(REPO / "scenarios" / scenario_id)
        problems = imbalances(ArgumentLibrary(scenario, InfluenceModel(scenario)))
        print(
            f"\n{scenario_id}\n  arguments: {'; '.join(problems) or 'every option has as much to work with'}"
        )
        print(f"  headlines push: {headline_push(scenario, scenario.plan_for('campaign'))}")
        one, two, gained = amplification(scenario_id, seeds)
        print(
            f"  headlines off, {one} against {two}: {gained:+.1f} points (at most +{MOST_AMPLIFICATION:g})"
        )
        fine &= not problems and gained <= MOST_AMPLIFICATION
        for option in scenario.option_ids:
            pulled = drag(scenario_id, option, seeds)
            print(f"  a model leaning to {option}: {pulled:+.2f} voices (at most +{MOST_DRAG:g})")
            fine &= pulled <= MOST_DRAG
        a, b = scenario.option_ids[:2]
        for x, y in ((a, b), (b, a)):
            before = stats.mean(standing(run(scenario_id, s))[x] for s in range(1, seeds + 1))
            after = stats.mean(
                standing(run(scenario_id, s, change=swap(a, b)))[y] for s in range(1, seeds + 1)
            )
            print(f"  {x} ends with {before:.1f}; {y}, given everything {x} has, with {after:.1f}")
    return fine


def main() -> int:
    parser = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawTextHelpFormatter
    )
    parser.add_argument("scenarios", nargs="*", help=f"default: {' '.join(SCENARIOS)}")
    parser.add_argument("--seeds", type=int, default=6)
    parser.add_argument(
        "--neutral", action="store_true", help="also run the even-handedness checks"
    )
    args = parser.parse_args()
    chosen = args.scenarios or list(SCENARIOS)
    if unknown := set(chosen) - set(SCENARIOS):
        parser.error(f"no ranges for {sorted(unknown)}")
    fine = table(chosen, args.seeds)
    if args.neutral:
        fine &= even_handed(chosen, args.seeds)
    print("\nEverything is in range." if fine else "\nOut of range: see the rows marked ✗ above.")
    return 0 if fine else 1


if __name__ == "__main__":
    sys.exit(main())
