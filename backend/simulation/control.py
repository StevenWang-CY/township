"""The transport of whatever is playing, a live run or a recording: pause, speed,
skipping to the next day, and stopping."""

from __future__ import annotations

import asyncio
import time

#: How fast people read a line over somebody's head, the breath around it, and
#: the time it takes to walk up and to turn away. The scene keeps nearly the
#: same clock (``frontend/src/lib/story/pace.ts``).
_CHARS_PER_S = 17.0
_BREATH_S = 0.65
_LINE_AT_LEAST_S = 1.5
_COMING_AND_GOING_S = 4.0
#: How soon a run that is resting between beats notices the transport.
_LOOK_UP_S = 0.2


def hearing_time(dialogue: str) -> float:
    """Seconds it takes to stand by and hear a conversation through."""
    lines = [line.partition(": ")[2] for line in dialogue.split("\n")]
    said = [max(_LINE_AT_LEAST_S, _BREATH_S + len(x) / _CHARS_PER_S) for x in lines if x]
    return _COMING_AND_GOING_S + sum(said) if said else 0.0


def where_it_is(beat: dict, plan: list[dict], rounds: int) -> dict:
    """Where in its calendar something is while it plays ``beat``."""
    days = {row.get("day") for row in plan} - {None}
    return {
        **{key: beat.get(key) for key in ("day", "date", "weekday", "beat", "label")},
        "total_days": len(days) or None,
        "progress": round((beat["round"] + 1) / max(1, rounds), 4),
    }


class RunControl:
    """Pause, resume and stop at beat barriers, a multiplier for the pause
    between beats, and "skip to the next day"."""

    def __init__(self) -> None:
        self._resume = asyncio.Event()
        self._resume.set()
        self.speed = 1.0
        self.paused_reason: str | None = None
        self.skip_to_day: int | None = None
        self.stopping = False

    def clear(self) -> None:
        """What was asked of one run is not asked of the next."""
        self.skip_to_day, self.stopping = None, False
        self.resume()

    @property
    def paused(self) -> bool:
        return not self._resume.is_set()

    def pause(self, reason: str | None = "paused") -> None:
        if self.stopping:
            return  # there is nothing left to hold back
        self.paused_reason = reason
        self._resume.clear()

    def resume(self) -> None:
        self.paused_reason = None
        self._resume.set()

    def set_speed(self, multiplier: float) -> None:
        # As far as either of them goes: a run to 64x, a recording to 1000x.
        self.speed = max(0.1, min(1000.0, float(multiplier)))

    def skip_day(self, current_day: int | None) -> None:
        self.skip_to_day = (current_day or 0) + 1
        self.resume()

    def stop(self) -> None:
        """End it at the next barrier, paused or not."""
        self.stopping = True
        self.resume()

    async def wait(self) -> None:
        await self._resume.wait()

    def begin_beat(self, day: int | None) -> None:
        """A skip is over once the day it was heading for begins."""
        if self.skip_to_day is not None and (day or 0) >= self.skip_to_day:
            self.skip_to_day = None

    def pause_before(self, next_day: int | None, seconds: float) -> float:
        """How long to wait before a beat: nothing while skipping ahead, or
        when it is not going to be played."""
        skipping = self.skip_to_day is not None and (next_day or 0) < self.skip_to_day
        return 0.0 if skipping or self.stopping else seconds / self.speed

    async def rest(self, next_day: int | None, seconds: float, since: float) -> None:
        """Let a beat that began at ``since`` last ``seconds`` at 1x. A change of
        speed, a skip or a stop counts from the moment it is made."""
        while (left := self.pause_before(next_day, seconds) - (time.monotonic() - since)) > 0:
            await asyncio.sleep(min(left, _LOOK_UP_S))
