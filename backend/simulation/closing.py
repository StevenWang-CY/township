"""
The end of a conversation: what it settled, what it left open, and what each
person takes with them.

By now everything that was said has already landed (``talk.py``). This writes
it into people's memories, closes the business that brought them together, and
opens whatever they walked away with. A talk is planned to its end but may
break off, when a model fails somebody in the middle of it. Then only what was
said has happened: nobody falls out, makes up or is answered by the plan.
"""

from __future__ import annotations

from collections.abc import Awaitable, Callable

from backend.community.typeset import typeset
from backend.core.names import known_as
from backend.core.places import place_phrase
from backend.core.types import (
    AgentState,
    ConversationEndedEvent,
    ConversationRecord,
    CrossTownGossipEvent,
    TalkOutcome,
    Thread,
    ThreadRef,
)

from . import captions, prompts, threads, ties
from . import constants as C
from .arguments import Argument
from .context import Context
from .live import Live, clip_text


def _did(live: Live, move: str) -> bool:
    """Whether the talk got as far as this."""
    return any(turn.move == move for turn, _ in live.spoken)


class Closing:
    def __init__(self, ctx: Context) -> None:
        self.ctx = ctx
        self.mind = ctx.mind

    async def close(self, live: Live, emit: Callable[[object], Awaitable[None]]) -> None:
        broke_off = len(live.spoken) < len(live.exchange.turns)
        if broke_off:
            self._forget_the_rest(live)
            summary = captions.broke_off(live.meeting, bool(live.spoken), live.rng("outcome"))
        else:
            summary = captions.outcome(live.meeting, live.exchange, live.rng("outcome"))
        thread, outcomes, takeaways = None, self._outcomes(live), {}
        if live.spoken:
            thread = self._settle_business(live)
            self._remember_each_other(live)
            takeaways = self._takeaways(live, outcomes)
            record = self._record(live, outcomes, takeaways)
            for person in live.people:
                person.conversations.append(record)
                self._remember(live, person)
            for event in self._word_travels(live):
                await emit(event)
        await emit(
            ConversationEndedEvent(
                conversation_id=live.id,
                summary=typeset(summary),
                takeaways=takeaways,
                town=live.town,
                outcomes=outcomes,
                thread=thread,
            )
        )

    @staticmethod
    def _forget_the_rest(live: Live) -> None:
        """What was still to come when a talk broke off never happened."""
        exchange = live.exchange
        exchange.turns = [turn for turn, _ in live.spoken]
        exchange.question = None
        exchange.quarrel = exchange.quarrel and _did(live, "walk_off")
        if not any(exchange.matter in (turn.argument, turn.about) for turn in exchange.turns):
            exchange.matter = None

    # ── Business ─────────────────────────────────────────────────────────

    def _settle_business(self, live: Live) -> ThreadRef | None:
        """Close what this talk was about, if it got that far; open what it
        left behind."""
        thread, exchange = live.meeting.thread, live.exchange
        a, b = live.people[:2]
        before = thread.status if thread else None
        if thread is not None:
            if thread.kind == "quarrel":
                if _did(live, "accept"):
                    thread.status = "repaired"
                    ties.set_strain(a, b, C.STRAIN_LEFT)
            elif thread.kind == "errand":
                if any(turn.by == b.agent_id for turn, _ in live.spoken):
                    thread.status = "done"
            elif live.meeting.kind == "return":
                thread.status = "returned"  # it is the first thing they say
            else:
                supplied = next((t for t, _ in live.spoken if t.move == "supply"), None)
                if supplied and supplied.argument:
                    threads.found(thread, supplied.argument.id, supplied.by, live.round)
        opened = None
        if exchange.quarrel:
            opened = self._fall_out(live, a, b)
        elif exchange.question is not None:
            opened = self._leave_a_question(live)
        if opened is None and (thread is None or thread.status == before):
            return None
        shown = opened or thread
        return ThreadRef(
            id=shown.id, kind=shown.kind, status=shown.status, owner=shown.owner, other=shown.other
        )

    def _fall_out(self, live: Live, a: AgentState, b: AgentState) -> Thread:
        ties.add_strain(a, b, C.STRAIN_ADDED, live.round)
        # Either of them may turn out to be the one who walks over.
        owner, other = (a, b) if live.rng("walks over").random() < 0.5 else (b, a)
        matter = live.exchange.matter
        thread = Thread(
            id=f"th:{live.id}",
            kind="quarrel",
            owner=owner.agent_id,
            other=other.agent_id,
            argument_id=matter.id if matter else None,
            opened_round=live.round,
            due_round=live.round + C.QUARREL_LASTS_BEATS,
            ref=live.ref,
        )
        owner.threads.append(thread)
        return thread

    def _leave_a_question(self, live: Live) -> Thread:
        question = live.exchange.question
        thread = Thread(
            id=f"th:{live.id}",
            kind="unanswered",
            owner=question.owner,
            other=question.asker,
            argument_id=question.argument.id,
            issue=question.argument.issue,
            opened_round=live.round,
            due_round=live.round + live.rng("due").randint(*C.QUESTION_BEATS),
            ref=live.ref,
        )
        live.talking.people[question.owner].threads.append(thread)
        return thread

    def _remember_each_other(self, live: Live) -> None:
        stances = set(live.stances.values())
        same = len(stances) == 1 and self.mind.undecided not in stances
        if live.meeting.kind == "repair":
            rate = C.TIE_REPAIRED if _did(live, "accept") else 0.0
        elif live.exchange.quarrel:
            rate = 0.0
        else:
            rate = C.TIE_SAME_SIDE if same else C.TIE_ACROSS
        issue = live.exchange.matter.issue if live.exchange.matter else None
        for n, one in enumerate(live.people):
            for two in live.people[n + 1 :]:
                ties.meet(one, two, live.round, issue, live.stances)
                if rate:
                    ties.grow(one, two, rate)

    # ── What it did to them ──────────────────────────────────────────────

    def _outcomes(self, live: Live) -> list[TalkOutcome]:
        out = []
        for person in live.people:
            before = live.before[person.agent_id]
            after = self.mind.model.readout(person.beliefs)
            utilities = person.beliefs.utilities
            rivals = [u for o, u in utilities.items() if o != before.top]
            lead = utilities.get(before.top, 0.0) - max(rivals, default=0.0)
            shift = lead - before.margin
            contrary = any(
                t.argument
                and t.by != person.agent_id
                and not self.mind.library.favours(t.argument, before.top or "")
                for t, _ in live.spoken
            )
            if after.stance != before.stance:
                outcome = "moved"
            elif shift >= C.MOVED:
                outcome = "firmed"
            elif shift <= -C.MOVED:
                outcome = "softened"
            else:
                outcome = "held" if contrary else "same"
            pushes = live.pushes.get(person.agent_id, {})
            strongest = max(pushes, key=lambda k: pushes[k]) if pushes else None
            out.append(
                TalkOutcome(agent_id=person.agent_id, outcome=outcome, argument_id=strongest)
            )
        return out

    def _takeaways(self, live: Live, outcomes: list[TalkOutcome]) -> dict[str, str]:
        """A note to self from everyone the talk did something to. Most talks
        leave most people as they were, and then there is nothing to add."""
        out = {}
        question = live.exchange.question
        pair = [p.agent_id for p in live.people[:2]]
        for row in outcomes:
            person = live.talking.people[row.agent_id]
            other = self._who_said(live, person, row)
            what, argument = row.outcome, self.mind.library.get(row.argument_id)
            if live.meeting.kind == "repair":
                if not _did(live, "accept"):
                    continue
                what, argument = "repair", None
            elif live.exchange.quarrel and row.agent_id in pair:
                what = "quarrel"
            elif question and question.owner == row.agent_id:
                stuck = live.stances[row.agent_id] != self.mind.undecided or any(
                    t.by == row.agent_id and t.move == "no_answer" for t, _ in live.spoken
                )
                what, argument = "question" if stuck else "chewing", question.argument
                other = live.talking.people[question.asker]
            elif row.agent_id not in pair and what == "held":
                continue  # they only happened to be standing there
            elif what == "firmed" and live.rng(f"kept {row.agent_id}").random() < 0.5:
                continue  # being agreed with is not always worth a note
            text = live.takeaways.get(row.agent_id) or self.ctx.accounts.takeaway(
                person, other.agent_id, what, argument, live.talking
            )
            if text:
                out[row.agent_id] = text
        return out

    def _who_said(self, live: Live, person: AgentState, row: TalkOutcome) -> AgentState:
        """Whoever it was that got to them: with the argument that did it, or,
        when they held, with the one they held against."""
        top = live.before[person.agent_id].top or ""
        for turn, _ in reversed(live.spoken):
            if turn.argument is None or turn.by == person.agent_id:
                continue
            against = not self.mind.library.favours(turn.argument, top)
            if against if row.outcome == "held" else turn.argument.id == row.argument_id:
                return live.talking.people[turn.by]
        return live.people[1] if person is live.people[0] else live.people[0]

    # ── Memory ───────────────────────────────────────────────────────────

    def _record(
        self, live: Live, outcomes: list[TalkOutcome], takeaways: dict[str, str]
    ) -> ConversationRecord:
        matter, names = live.exchange.matter, self.ctx.names
        return ConversationRecord(
            agents=[p.agent_id for p in live.people],
            location=live.meeting.place,
            topic=live.topic,
            dialogue="\n".join(
                f"{names.get(t.by, t.by)}: {' '.join(text.split())}" for t, text in live.spoken
            ),
            key_takeaways={names.get(i, i): text for i, text in takeaways.items()},
            round_number=live.round,
            id=live.id,
            partner_stances=live.stances,
            sentiments=live.sentiments,
            roles=live.roles,
            kind=live.meeting.kind,
            why=live.meeting.why,
            town=live.town,
            matter=matter.id if matter else None,
            issue=matter.issue if matter else None,
            turns=[
                {
                    "by": t.by,
                    "to": t.to,
                    "move": t.move,
                    "argument": t.argument.id if t.argument else None,
                    "lead": live.talking.leads.get(n, 0),
                }
                for n, (t, _) in enumerate(live.spoken)
            ],
            outcomes={o.agent_id: o.outcome for o in outcomes},
            stops=live.meeting.stops,
        )

    def _remember(self, live: Live, person: AgentState) -> None:
        """What each of them could tell you about it tomorrow."""
        names = self.ctx.names
        others = [p.definition.name for p in live.people if p is not person]
        company = " and ".join([", ".join(others[:-1]), others[-1]] if others[1:] else others)
        rows = [
            f"{'You' if t.by == person.agent_id else known_as(names.get(t.by, t.by))}: "
            f"“{clip_text(text, 160)}”"
            for t, text in live.spoken
            if text and (t.by == person.agent_id or t.argument)
        ]
        pushed = sum(live.pushes.get(person.agent_id, {}).values())
        person.remember(
            "conversation",
            live.round,
            f"{prompts.when(live.spec)}, {place_phrase(live.meeting.place)}, with {company}. "
            + " ".join(rows[:3]),
            refs=[live.ref],
            salience=min(1.0, 0.45 + pushed * 2),
        )

    def _word_travels(self, live: Live) -> list[CrossTownGossipEvent]:
        """A talk between people of two towns: the visitor takes something home
        to repeat, and the feed hears each side's words cross the line."""
        visitors = [p for p in live.people if p.definition.town != live.town]
        locals_ = [p for p in live.people if p.definition.town == live.town]
        opener = live.people[0]
        carried = {t.argument.id for t, _ in live.spoken if t.move == "carry" and t.argument}
        if carried:
            opener.pending_topics = [r for r in opener.pending_topics if r[0] not in carried]
        if not visitors or not locals_:
            return []
        for visitor in visitors:
            heard: Argument | None = next(
                (t.argument for t, _ in live.spoken if t.argument and t.by != visitor.agent_id),
                live.exchange.matter,
            )
            if heard and all(row[0] != heard.id for row in visitor.pending_topics):
                visitor.pending_topics.append([heard.id, live.ref, live.town])
        events = []
        for src, dst in ((visitors[0], locals_[0]), (locals_[0], visitors[0])):
            said = next((text for t, text in live.spoken if t.by == src.agent_id and text), "")
            events.append(
                CrossTownGossipEvent(
                    from_town=src.definition.town,
                    to_town=dst.definition.town,
                    from_agent=src.agent_id,
                    to_agent=dst.agent_id,
                    message=clip_text(said or live.topic, 160),
                )
            )
        return events
