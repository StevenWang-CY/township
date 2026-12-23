"""
Which beats a run plays.

A run follows the scenario's one-day plan or its calendar, trimmed as asked,
and may be asked to stop after so many beats. One that is picked up again goes
on with the calendar it was started with, from the beat after its last,
whatever the caller asks for now.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import date

from backend.core.scenario import RoundSpec, Scenario


@dataclass(frozen=True)
class BeatPlan:
    preset: str
    days: int | None
    until_election: bool
    #: The whole plan, and as much of it as this run was asked to play.
    whole: list[RoundSpec]
    beats: list[RoundSpec]
    #: The last round already played, when a run is picked up again.
    left_at: int = -1

    @classmethod
    def choose(
        cls,
        scenario: Scenario,
        preset: str = "quick",
        *,
        days: int | None = None,
        until_election: bool = False,
        rounds: int | None = None,
        left_at: int = -1,
    ) -> BeatPlan:
        if rounds is not None and rounds < 1:
            raise ValueError("num_rounds must be at least 1")
        whole = scenario.plan_for(preset, days=days, until_election=until_election)
        return cls(preset, days, until_election, whole, whole[:rounds], left_at)

    @classmethod
    def go_on(cls, scenario: Scenario, checkpoint: dict, rounds: int | None = None) -> BeatPlan:
        """What is left of a run that stopped."""
        if checkpoint.get("scenario_id") != scenario.id:
            raise ValueError("this run belongs to a different scenario")
        plan = cls.choose(
            scenario,
            **_started_with(checkpoint, scenario),
            rounds=rounds,
            left_at=checkpoint["round"],
        )
        last = next((spec for spec in plan.whole if spec.round == plan.left_at), None)
        if last is None or last.day != checkpoint.get("day"):
            raise ValueError("the scenario's calendar has changed since this run stopped")
        if not plan.left and checkpoint.get("ended", True):
            raise ValueError("there is nothing left of this run to play")
        return plan

    @property
    def started_with(self) -> dict:
        """What a checkpoint keeps, to find the same plan again."""
        return {"preset": self.preset, "days": self.days, "until_election": self.until_election}

    @property
    def played(self) -> list[RoundSpec]:
        return [spec for spec in self.whole if spec.round <= self.left_at]

    @property
    def left(self) -> list[RoundSpec]:
        return [spec for spec in self.beats if spec.round > self.left_at]

    def ends_the_day(self, spec: RoundSpec) -> bool:
        """Whether the whole plan has nothing more for that day."""
        return not any(s.day == spec.day and s.round > spec.round for s in self.whole)


def _started_with(checkpoint: dict, scenario: Scenario) -> dict:
    """The first checkpoints did not say what their run was started with. They
    kept its plan, which shows the first day and the last."""
    preset = checkpoint.get("preset") or "quick"
    if "until_election" in checkpoint:
        return {key: checkpoint[key] for key in ("preset", "days", "until_election")}
    dates = [row["date"] for row in checkpoint.get("plan") or [] if row.get("date")]
    if not dates or scenario.campaign is None:
        return {"preset": preset, "days": None, "until_election": False}
    vote = date.fromisoformat(scenario.campaign.election_date)
    return {
        "preset": preset,
        "days": (vote - date.fromisoformat(dates[0])).days + 1,
        "until_election": date.fromisoformat(dates[-1]) == vote,
    }
