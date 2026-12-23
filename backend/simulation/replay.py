import asyncio
import json
import logging
import time
from collections import Counter
from pathlib import Path

from ..core.artifacts import (
    ArtifactFormatError,
    ArtifactPrivacyError,
    require_replay_artifact,
)
from ..core.event_bus import EventBus
from ..core.types import (
    PRIVATE_EVENT_TYPES,
    AgentMovedEvent,
    AgentSpeechEvent,
    BallotCastEvent,
    ConversationEndedEvent,
    ConversationStartedEvent,
    CrossTownGossipEvent,
    ElectionResultEvent,
    GodsViewResultEvent,
    GodViewInjectionEvent,
    NewsInjectedEvent,
    NewsReactionEvent,
    OpinionChangedEvent,
    RelationshipUpdateEvent,
    RoundEndedEvent,
    RoundStartedEvent,
    SimulationEndedEvent,
    SimulationStartedEvent,
    WeatherChangedEvent,
    WorldClockTickEvent,
)
from .control import RunControl, where_it_is

logger = logging.getLogger(__name__)

# Map event type strings to their Pydantic model classes (past-tense, current).
EVENT_TYPE_MAP = {
    "round_started": RoundStartedEvent,
    "round_ended": RoundEndedEvent,
    "agent_moved": AgentMovedEvent,
    "agent_speech": AgentSpeechEvent,
    "conversation_started": ConversationStartedEvent,
    "conversation_ended": ConversationEndedEvent,
    "opinion_changed": OpinionChangedEvent,
    "ballot_cast": BallotCastEvent,
    "election_result": ElectionResultEvent,
    "news_injected": NewsInjectedEvent,
    "news_reaction": NewsReactionEvent,
    "cross_town_gossip": CrossTownGossipEvent,
    "god_view_injection": GodViewInjectionEvent,
    "gods_view_result": GodsViewResultEvent,
    "simulation_started": SimulationStartedEvent,
    "simulation_ended": SimulationEndedEvent,
    "world_clock_tick": WorldClockTickEvent,
    "weather_changed": WeatherChangedEvent,
    "relationship_update": RelationshipUpdateEvent,
}

# Delay between events by type (seconds at 1x speed)
EVENT_DELAYS = {
    "round_started": 1.0,
    "round_ended": 0.4,
    # A whole town changes places when the hour does: they set off together.
    "agent_moved": 0.04,
    "agent_speech": 1.5,
    "conversation_started": 0.5,
    "conversation_ended": 0.3,
    "opinion_changed": 0.8,
    "ballot_cast": 0.6,
    "election_result": 1.5,
    "news_injected": 2.0,
    "news_reaction": 0.4,
    "cross_town_gossip": 1.0,
    "god_view_injection": 2.0,
    "gods_view_result": 0.5,
    "simulation_started": 0.5,
    "simulation_ended": 0.0,
    "world_clock_tick": 0.1,
    "weather_changed": 0.5,
    "relationship_update": 0.2,
}


def _deserialize_event(event_data: dict):
    """Convert a raw event dict back into a typed Pydantic event."""
    event_type = event_data.get("type", "unknown")
    model_class = EVENT_TYPE_MAP.get(event_type)
    if model_class:
        try:
            return model_class.model_validate(event_data)
        except Exception as e:
            logger.warning(f"Failed to deserialize event type '{event_type}': {e}")
            return None
    else:
        logger.warning(f"Unknown event type: {event_type}")
        return None


class Recording:
    """A recorded run on its way through the bus again. It answers the same
    transport as a live one: pause, speed, on to the next day, stop."""

    def __init__(self, event_bus: EventBus, events: list[dict], control: RunControl) -> None:
        self.bus, self.events, self.control = event_bus, events, control
        # How the run opened, the beat that is on, and what each town came to
        # at the end of its last one.
        self._opening: dict = {}
        self._beat: dict = {}
        self._towns: dict[str, dict] = {}
        self._over = True

    @classmethod
    def load(cls, event_bus: EventBus, path: str | Path, control: RunControl) -> "Recording":
        document = json.loads(Path(path).read_text(encoding="utf-8"))
        return cls(event_bus, require_replay_artifact(document), control)

    def status(self) -> dict:
        """Where it is, the way a run says where it is."""
        status = {key: self._opening.get(key) for key in ("preset", "run_id")}
        if not self._beat:
            return status
        rounds = self._beat["total_rounds"]
        return {
            **status,
            **where_it_is(self._beat, self._opening.get("plan") or [], rounds),
            "current_round": self._beat["round"],
            "total_rounds": rounds,
        }

    async def play(self) -> None:
        for row in self.events:
            kind = row.get("type", "unknown")
            if kind in PRIVATE_EVENT_TYPES:
                logger.warning("Skipping private event type during replay: %s", kind)
                continue
            event = _deserialize_event(row)
            if event is None:
                continue
            await self.control.wait()
            if self.control.stopping:
                break
            self._keep_up_with(row)
            began = time.monotonic()
            await self.bus.publish(event)
            await self.control.rest(self._beat.get("day"), EVENT_DELAYS.get(kind, 0.5), began)
            # However fast it goes, nobody watching is left behind: a recording
            # is only a show, and can wait for them.
            await asyncio.sleep(0)
            await self.bus.let_them_catch_up()
        if not self._over:
            await self.bus.publish(SimulationEndedEvent(summary=self._as_far_as_it_got()))

    def _keep_up_with(self, row: dict) -> None:
        kind = row["type"]
        if kind == "simulation_started":
            self._opening, self._beat, self._towns, self._over = row, {}, {}, False
        elif kind == "round_started":
            self._beat = row
            self.control.begin_beat(row.get("day"))
        elif kind == "round_ended":
            self._towns.update({town["town"]: town for town in row.get("summary") or []})
        elif kind == "simulation_ended":
            self._over = True

    def _as_far_as_it_got(self) -> dict:
        """The end of a recording that was cut short: where the towns stood by
        then, and nothing of what came after."""
        opinions: Counter[str] = Counter()
        for town in self._towns.values():
            opinions.update(town.get("opinions") or {})
        return {
            "round": self._beat.get("round", 0),
            "town_summaries": list(self._towns.values()),
            "overall_opinions": dict(opinions),
            "cross_town_themes": [],
            "consensus_zones": [],
            "fault_lines": [],
            "stopped_reason": "stopped",
        }


async def replay(event_bus: EventBus, cache_path: str, speed: float = 1.0) -> None:
    """Play a recording through ``event_bus`` from beginning to end, ``speed``
    times as fast as people talk."""
    if not Path(cache_path).exists():
        logger.error("Cache file not found: %s", cache_path)
        return
    control = RunControl()
    control.set_speed(speed)
    recording = Recording.load(event_bus, cache_path, control)
    logger.info("Replaying %d events at %gx from %s", len(recording.events), speed, cache_path)
    await recording.play()
    logger.info("Replay complete")


async def load_cache_summary(cache_path: str) -> dict:
    """Load just the summary data from a cache file without replaying."""
    path = Path(cache_path)
    if not path.exists():
        logger.warning("Replay cache does not exist: %s", path)
        return {"error": "cache_not_found"}

    try:
        with open(path) as f:
            cache_data = json.load(f)
    except (OSError, json.JSONDecodeError) as exc:
        logger.warning("Replay cache could not be read: %s", exc)
        return {"error": "cache_invalid"}

    try:
        events = require_replay_artifact(cache_data)
    except ArtifactPrivacyError:
        logger.warning("Refusing an unversioned replay artifact: %s", path)
        return {"error": "legacy_artifact_restricted"}
    except ArtifactFormatError as exc:
        logger.warning("Replay cache has an invalid shape: %s", exc)
        return {"error": "cache_invalid"}

    return {
        "total_events": sum(
            event.get("type") not in PRIVATE_EVENT_TYPES
            for event in events
            if isinstance(event, dict)
        ),
        "district_summary": cache_data.get("district_summary"),
        "usage": cache_data.get("usage"),
    }
