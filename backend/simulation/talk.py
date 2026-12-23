"""
The one stage every conversation is played on.

A meeting is planned (``exchange.plan``), then spoken turn by turn: find the
words, let what was said land on everyone who heard it, publish the line.
Whatever writes to a ledger was therefore said out loud, in front of the
person it moved, at a place both were in, and a change of mind can always
cite a conversation a viewer could have watched.

Talks of one beat are worked out side by side but published one after
another, so a town speaks with one voice at a time and a recording reads in
order even when a model answers out of it.
"""

from __future__ import annotations

import asyncio
import hashlib
import logging
from collections.abc import Awaitable, Callable, Iterable
from dataclasses import dataclass

from backend.community import grammar
from backend.community.typeset import typeset, unwrapped
from backend.core.scenario import RoundSpec
from backend.core.types import (
    AgentMovedEvent,
    AgentSpeechEvent,
    AgentState,
    CivicAgentState,
    Conversation,
    ConversationStartedEvent,
    TalkMatter,
    TalkReason,
)

from . import captions, prompts, threads, ties
from .closing import Closing
from .context import Context
from .encounters import Encounter
from .exchange import Exchange, Turn, plan
from .live import Live, clip_text
from .words import Talking

logger = logging.getLogger(__name__)

Emit = Callable[[object], Awaitable[None]]

#: A spoken line goes out whole: the player decides how to page it. The cap
#: only stops a runaway model reply from flooding the stream.
SPEECH_LIMIT = 1200
#: How far back a line counts as going round town: about two days.
_LATELY_BEATS = 6
#: Where up to four people stand around a landmark's middle.
_AROUND = ((-30, 0), (30, 0), (0, 26), (0, -26))


def talk_id(scenario_id: str, town: str, round_num: int, people: list[AgentState]) -> str:
    """The same people meeting at the same moment of the same story always have
    the same conversation, so the id says who and when and nothing about luck."""
    who = ",".join(sorted(p.agent_id for p in people))
    return hashlib.sha256(f"{scenario_id}|{town}|{round_num}|{who}".encode()).hexdigest()[:8]


def said_lately(town: str, round_num: int, people: Iterable[AgentState]) -> list[str]:
    """What has been said around this town these past two days."""
    seen: dict[str, str] = {}
    for person in people:
        for record in reversed(person.conversations):
            if record.round_number < round_num - _LATELY_BEATS:
                break
            if record.town == town and record.id and record.round_number < round_num:
                seen[record.id] = record.dialogue
    return list(seen.values())


class Unavailable(Exception):
    """The provider failed while someone was trying to speak."""


@dataclass
class Line:
    text: str
    sentiment: str
    gesture: str
    takeaway: str = ""


class TalkStage:
    def __init__(self, ctx: Context) -> None:
        self.ctx = ctx
        self.mind = ctx.mind
        self.words = ctx.words
        self.closing = Closing(ctx)

    # ── A beat of talk ───────────────────────────────────────────────────

    async def play_all(
        self,
        meetings: list[Encounter],
        town: str,
        round_num: int,
        spec: RoundSpec | None = None,
        around: Iterable[AgentState] = (),
    ) -> int:
        """Play a town's talks for this beat; returns how many took place.
        ``around`` is everyone in town, for what has been going round."""
        lately = said_lately(town, round_num, around)
        talks: list[tuple[Live, asyncio.Queue]] = []
        for meeting in meetings:
            try:
                live = self._open(meeting, town, round_num, spec, lately)
            except Exception:
                logger.exception("A conversation in %s never got started", town)
                continue
            talks.append((live, asyncio.Queue()))
            # The next table finds another way to say it.
            lately.append("\n".join(live.talking.said))

        async def run(live: Live, box: asyncio.Queue) -> bool:
            try:
                await self._play(live, box.put)
                return True
            except Exception:
                logger.exception("A conversation in %s broke off", town)
                return False
            finally:
                await box.put(None)

        tasks = [asyncio.create_task(run(live, box)) for live, box in talks]
        for _, box in talks:
            while (event := await box.get()) is not None:
                await self.ctx.bus.publish(event)
        return sum(await asyncio.gather(*tasks))

    async def _play(self, live: Live, emit: Emit) -> None:
        await self._gather(live, emit)
        await emit(ConversationStartedEvent(conversation=self._wire(live)))
        for person in live.people:
            person.state = CivicAgentState.DISCUSSING
        asked = self._model_turns(live.people, live.exchange)
        for index, turn in enumerate(live.exchange.turns):
            try:
                line = await self._speak(live, turn, index, index in asked)
            except Unavailable:
                live.talking.people[turn.by].state = CivicAgentState.ERROR
                live.exchange.question = None
                break
            self._land(live, turn)
            live.spoken.append((turn, line.text if line else ""))
            if line:
                live.sentiments[turn.by] = line.sentiment
                if line.takeaway:
                    live.takeaways[turn.by] = line.takeaway
                await emit(self._speech(live, turn, index, line))
        for person in live.people:
            if person.state != CivicAgentState.ERROR:
                person.state = CivicAgentState.IDLE
        await self.closing.close(live, emit)

    # ── Opening ──────────────────────────────────────────────────────────

    def _open(
        self,
        meeting: Encounter,
        town: str,
        round_num: int,
        spec: RoundSpec | None,
        lately: list[str],
    ) -> Live:
        people = meeting.members
        exchange = plan(self.mind, meeting, round_num)
        cid = talk_id(self.ctx.scenario.id, town, round_num, people)
        hour = spec.clock_tuple()[0] if spec else 12
        talking = Talking(cid, people, hour, self.ctx.weather, town, lately)
        thread = meeting.thread
        if thread is not None and thread.kind == "unanswered":
            talking.other = self.words.known(thread.other)
        if thread is not None and thread.kind == "errand" and thread.ref.startswith("goal:"):
            talking.errand = thread.ref.removeprefix("goal:")
        for row in people[0].pending_topics:
            if exchange.matter and row[0] == exchange.matter.id and len(row) > 2:
                talking.away = self._town_name(row[2])
        return Live(
            meeting=meeting,
            exchange=exchange,
            id=cid,
            talking=talking,
            town=town,
            round=round_num,
            spec=spec,
            stances={p.agent_id: self.mind.stance(p) for p in people},
            before={p.agent_id: self.mind.model.readout(p.beliefs) for p in people},
            script=[self.words.line(turn, n, talking) for n, turn in enumerate(exchange.turns)],
        )

    def _town_name(self, town: str) -> str:
        return (self.ctx.towns.get(town) or {}).get("name") or town

    def _why(self, live: Live) -> str:
        home = self._town_name(live.people[0].definition.town)
        return typeset(
            captions.why(live.meeting, live.round, live.talking.other, home, live.rng("why"))
        )

    @staticmethod
    def _model_turns(people: list[AgentState], exchange: Exchange) -> set[int]:
        """Which turns are worth a model's time. Voices talking to each other
        speak for themselves throughout; a voice among neighbors gets one line
        of its own, the one that carries its point. Neighbors never get any."""
        voices = {p.agent_id for p in people if p.definition.tier == "voice"}
        turns = [n for n, t in enumerate(exchange.turns) if t.by in voices]
        if len(voices) > 1:
            return set(turns)
        pointed = [n for n in turns if exchange.turns[n].argument is not None]
        return set((pointed or turns)[:1])

    async def _gather(self, live: Live, emit: Emit) -> None:
        """Anyone not already there walks over."""
        place = live.meeting.place
        landmarks = (self.ctx.towns.get(live.town) or {}).get("landmarks", [])
        spot = next((lm for lm in landmarks if lm["name"] == place), {})
        for person, (dx, dy) in zip(live.people, _AROUND, strict=False):
            if person.current_location == place:
                continue
            await emit(
                AgentMovedEvent(
                    agent_id=person.agent_id,
                    agent_name=person.definition.name,
                    town=live.town,
                    home_town=person.definition.town,
                    from_location=person.current_location,
                    to_location=place,
                    x=spot.get("x", 400) + dx,
                    y=spot.get("y", 300) + dy,
                )
            )
            person.current_location = place

    def _wire(self, live: Live) -> Conversation:
        matter, spec, meeting = live.exchange.matter, live.spec, live.meeting
        return Conversation(
            id=live.id,
            participants=[p.agent_id for p in live.people],
            participant_names=[p.definition.name for p in live.people],
            town=live.town,
            location=meeting.place,
            topic=live.topic,
            round=live.round,
            timestamp=f"{spec.date}T{spec.clock}:00" if spec and spec.date else "",
            roles=live.roles,
            kind=meeting.kind,
            why=TalkReason(kind=meeting.why, text=self._why(live)),
            matter=TalkMatter(
                issue=matter.issue,
                issue_label=self.mind.model.issue_label(matter.issue),
                label=typeset(matter.short),
                argument_id=matter.id,
            )
            if matter
            else None,
            thread_id=meeting.thread.id if meeting.thread else None,
        )

    # ── Speaking ─────────────────────────────────────────────────────────

    async def _speak(self, live: Live, turn: Turn, index: int, ask: bool) -> Line | None:
        """The words for one turn, or None when it is only a gesture."""
        move = grammar.MOVES[turn.move]
        sentiment = move.sentiment
        if turn.move == "counter" and not self._at_odds(live, turn):
            sentiment = "neutral"
        scripted = live.script[index]
        line = Line(scripted, sentiment, move.gesture) if scripted else None
        if not ask:
            return line
        spoken = await self._ask_model(live, turn, line, sentiment)
        if spoken is not None and spoken.text != scripted:
            live.talking.leads.pop(index, None)
        return spoken

    def _at_odds(self, live: Live, turn: Turn) -> bool:
        """Friends can disagree without raising their voices."""
        a, b = live.talking.people[turn.by], live.talking.people.get(turn.to or "")
        return b is None or ties.strain(a, b) > 0.1 or ties.tie(a, b) < 0.4

    async def _ask_model(
        self, live: Live, turn: Turn, line: Line | None, sentiment: str
    ) -> Line | None:
        speaker, move = live.talking.people[turn.by], grammar.MOVES[turn.move]
        message = prompts.turn_message(
            turn,
            speaker,
            live.people,
            moment=prompts.when(live.spec),
            to_go=prompts.days_to_go(self.ctx.scenario, live.spec),
            place=live.meeting.place,
            why=self._why(live),
            so_far=[f"{self.words.called(t.by)}: {text}" for t, text in live.spoken if text],
            names=self.ctx.names,
            other=live.talking.other,
            away=live.talking.away,
            goal=live.meeting.thread.text if live.meeting.thread else "",
        )
        result = await self.ctx.call(
            prior={
                "phase": "discuss",
                "say": line.text if line else "",
                "sentiment": sentiment,
                "gesture": move.gesture,
                "topic": live.topic,
            },
            system_prompt=self.ctx.system_prompt(speaker),
            messages=[{"role": "user", "content": message}],
            tools=self.ctx.tools(["Discuss"]),
            max_tokens=700,
            model=speaker.definition.model,
        )
        if result.get("stop_reason") == "error":
            logger.error("No line from %s: %s", speaker.agent_id, result.get("error"))
            raise Unavailable
        said = self.ctx.read(result, "Discuss")
        reply = str(result.get("text") or "").strip()
        # Talking without the tool is talking. Half a form is nothing to say.
        text = said.get("response") or ("" if "{" in reply else reply)
        if not text:
            return line
        return Line(
            typeset(unwrapped(text)),
            said.get("sentiment", sentiment),
            said.get("gesture", move.gesture),
            typeset(said.get("key_takeaway", "")),
        )

    def _speech(self, live: Live, turn: Turn, index: int, line: Line) -> AgentSpeechEvent:
        argument = turn.argument or turn.about
        return AgentSpeechEvent(
            agent_id=turn.by,
            agent_name=live.talking.people[turn.by].definition.name,
            town=live.town,
            text=clip_text(line.text, SPEECH_LIMIT),
            location=live.meeting.place,
            sentiment=line.sentiment,  # type: ignore[arg-type]
            gesture=line.gesture,
            conversation_id=live.id,
            to=turn.to,
            turn=index,
            move=turn.move,
            argument_id=argument.id if argument else None,
        )

    # ── Landing ──────────────────────────────────────────────────────────

    def _land(self, live: Live, turn: Turn) -> None:
        """What was just said reaches everyone standing there."""
        point = turn.argument
        if point is None:
            return
        speaker, roles = live.talking.people[turn.by], live.roles
        business = live.meeting.thread.owner if live.meeting.thread else None
        for hearer in live.people:
            if hearer is speaker:
                continue
            moved = self.mind.hear(
                hearer,
                speaker,
                point,
                role=roles[hearer.agent_id],
                ref=live.ref,
                round_num=live.round,
                salience=self.ctx.town_salience(live.town),
                weight=turn.weight,
            )
            if turn.answers:
                moved += self.mind.answer(
                    hearer,
                    speaker,
                    point,
                    turn.answers,
                    ref=live.ref,
                    round_num=live.round,
                    weight=turn.force,
                )
            row = live.pushes.setdefault(hearer.agent_id, {})
            row[point.id] = row.get(point.id, 0.0) + abs(moved)
            ties.tell(speaker, hearer.agent_id, point.id, live.round)
            if business != hearer.agent_id:
                threads.overhear(self.mind, hearer, speaker, point, live.round)
        self.mind.rehearse(speaker, point.id)
        self.ctx.note_issue(live.town, point.issue, 0.5)
