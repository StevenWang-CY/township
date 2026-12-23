"""
The deterministic influence model: what a resident makes of the options, and
the ledger of every push that got them there.

Every resident carries ``Beliefs``: a utility per option, normalised issue
weights, and a few traits. Arguments (``persuasion.py``), headlines and
campaign events push the utilities by bounded amounts, and each push is a
``LedgerEntry`` whose ref (``conv:<id>``, ``news:<id>``, ``event:<id>``) later
becomes the cause an opinion change cites. The read-out (stance, confidence)
is a pure function of the ledger, so the mock provider can render it as it
stands and a real model's account of itself can be checked against it.

The numbers live in ``constants.py``. Everything here is pure and seedless
except where a ``random.Random`` is passed in.
"""

from __future__ import annotations

import hashlib
import json
import math
from dataclasses import dataclass

from backend.core.types import AgentDefinition, AgentState, Ballot, Beliefs, LedgerEntry

from . import constants as C
from .issues import IssueIndex, build_issues, slug

EPS_GAP = C.EPS_GAP
UNDECIDED_MARGIN = C.UNDECIDED_MARGIN

_NO_PARTY = {"", "unaffiliated", "independent", "none", "unregistered", "not registered"}
#: Sources remembered per option: enough to know it was more than one.
_SOURCES_KEPT = 6


def clamp(value: float, lo: float, hi: float) -> float:
    return lo if value < lo else hi if value > hi else value


@dataclass
class Readout:
    stance: str
    confidence: int
    margin: float
    top: str | None
    second: str | None


class InfluenceModel:
    """Scenario-bound influence model. Construct once per run; stateless per agent."""

    def __init__(self, scenario) -> None:
        self.scenario = scenario
        self.option_ids: list[str] = list(scenario.option_ids)
        self.undecided_id: str = scenario.undecided_id
        # Campaign attention, set per beat by the engine.
        self.attention: float = 1.0
        self.groups: dict[str, str | None] = {
            o.id: (o.group or None) for o in scenario.config.options
        }
        self.issues = build_issues(scenario)
        self.issue_ids = [i.id for i in self.issues]
        self._index = IssueIndex(self.issues)
        # A[option][issue] in -1..1
        self.alignment: dict[str, dict[str, float]] = {
            o: self._alignment_for(o) for o in self.option_ids
        }
        self._content_key = {o: self._content(o) for o in self.option_ids}

    # ── Issue space ──────────────────────────────────────────────────────

    def _alignment_for(self, option_id: str) -> dict[str, float]:
        authored = {}
        try:
            authored = self.scenario.option_alignment(option_id)
        except AttributeError:  # pragma: no cover (older Scenario stubs)
            authored = {}
        if authored:
            return {i: float(authored.get(i, 0.0)) for i in self.issue_ids}
        # Fallback: +1 wherever the option states a position on the issue.
        data = self.scenario.options_data.get(option_id, {}) or {}
        stated = {slug(str(p.get("issue", ""))) for p in data.get("positions", []) or []}
        return {i: (1.0 if i in stated else 0.0) for i in self.issue_ids}

    def _content(self, option_id: str) -> str:
        """An option by what it stands for, never by its name, so an exact tie
        between two options cannot be settled by their labels."""
        data = self.scenario.options_data.get(option_id, {}) or {}
        stands_for = json.dumps(
            [self.alignment[option_id], self.groups[option_id], data.get("positions", [])],
            sort_keys=True,
            default=str,
        )
        return hashlib.sha256(stands_for.encode()).hexdigest()

    def match_issue(self, text: str) -> str | None:
        """Best issue for a free-text topic, concern or headline (None if nothing matches)."""
        return self._index.match(text)

    def same_subject(self, issue: str, one: str, other: str) -> bool:
        """An issue is a wide net: aid to Israel and a vacancy in the House are both
        national politics. Do two texts share a word of what they are filed for?"""
        return bool(self._index.words(one, issue) & self._index.words(other, issue))

    def issue_label(self, issue_id: str | None) -> str:
        return next((i.label for i in self.issues if i.id == issue_id), issue_id or "")

    # ── Traits and weights ───────────────────────────────────────────────

    def traits_for(self, defn: AgentDefinition) -> dict[str, float]:
        registered = (defn.political_registration or "").strip().lower() not in _NO_PARTY
        persuadability = defn.persuadability
        if persuadability is None:
            persuadability = (
                C.DEFAULT_PERSUADABILITY_REGISTERED
                if registered
                else C.DEFAULT_PERSUADABILITY_UNAFFILIATED
            )
        loyalty = defn.party_loyalty
        if loyalty is None:
            loyalty = C.DEFAULT_LOYALTY_REGISTERED if registered else C.DEFAULT_LOYALTY_UNAFFILIATED
        media = defn.media_diet if defn.media_diet is not None else C.DEFAULT_MEDIA_DIET
        return {
            "persuadability": float(persuadability),
            "party_loyalty": float(loyalty),
            "media_diet": float(media),
            "registered": 1.0 if registered else 0.0,
        }

    def weights_for(self, defn: AgentDefinition) -> dict[str, float]:
        weights: dict[str, float] = {i: 0.0 for i in self.issue_ids}
        if defn.issue_weights:
            for k, v in defn.issue_weights.items():
                if k in weights:
                    weights[k] += float(v)
        else:
            ranked = zip(defn.top_concerns, C.ISSUE_RANK_WEIGHTS, strict=False)
            for concern, weight in ranked:
                issue = self.match_issue(concern)
                if issue:
                    weights[issue] += weight
        total = sum(weights.values())
        if total <= 0 and weights:
            # No concern matched an issue: spread evenly so news still lands.
            return {k: 1.0 / len(weights) for k in weights}
        return {k: (v / total if total else 0.0) for k, v in weights.items()}

    def party_pull(self, defn: AgentDefinition, option_id: str) -> float:
        registered = (defn.political_registration or "").strip().lower()
        group = (self.groups.get(option_id) or "").strip().lower()
        if registered in _NO_PARTY or not group:
            return 0.0
        if registered == group or registered in group or group in registered:
            return C.PARTY_SAME
        return C.PARTY_OTHER

    # ── Seed ─────────────────────────────────────────────────────────────

    def seed(self, defn: AgentDefinition, rng, stance: str | None = None) -> Beliefs:
        """Initial beliefs. ``stance`` (a first opinion stated outright) gets a
        bonus so the ledger agrees with it."""
        traits = self.traits_for(defn)
        weights = self.weights_for(defn)
        utilities: dict[str, float] = {}
        for o in self.option_ids:
            u = sum(weights.get(i, 0.0) * self.alignment[o].get(i, 0.0) for i in self.issue_ids)
            u += traits["party_loyalty"] * self.party_pull(defn, o)
            u += C.SEED_LEAN_BONUS * ((defn.initial_lean == o) + (stance == o))
            u += C.SEED_NOISE * (rng.random() - 0.5)
            utilities[o] = u
        beliefs = Beliefs(utilities=utilities, weights=weights, traits=traits, salt=defn.name)
        if (stance or defn.initial_lean) == self.undecided_id:
            self._bring_even(beliefs)
        beliefs.anchor = dict(beliefs.utilities)
        beliefs.ledger.append(
            LedgerEntry(
                round=0,
                kind="seed",
                ref=self.persona_ref(defn),
                option=stance or defn.initial_lean,
                delta=0.0,
                note="where I start from",
            )
        )
        return beliefs

    def persona_ref(self, defn: AgentDefinition) -> str:
        top = defn.top_concerns[0] if defn.top_concerns else ""
        return f"persona:{self.match_issue(top) or 'values'}"

    def _bring_even(self, beliefs: Beliefs) -> None:
        """Keep the order of preference but pull the top two inside the
        undecided band: a declared fence-sitter leans, and no more than that."""
        ranked = sorted(beliefs.utilities.values(), reverse=True)
        if len(ranked) < 2:
            return
        margin = ranked[0] - ranked[1]
        target = UNDECIDED_MARGIN * C.FENCE_START
        if margin <= target:
            return
        mean = sum(beliefs.utilities.values()) / len(beliefs.utilities)
        shrink = target / margin
        for o in beliefs.utilities:
            beliefs.utilities[o] = mean + (beliefs.utilities[o] - mean) * shrink

    def adopt_stance(
        self,
        beliefs: Beliefs,
        stance: str,
        round_num: int,
        ref: str,
        note: str = "",
        *,
        soft: bool = False,
    ) -> None:
        """Align the ledger with a stance stated outright (a seed, a model at a
        read-out): the utilities move just enough that the read-out agrees, and
        the ledger records that they did. ``soft`` (a loosely attached
        neighbor's drawn lean) settles just inside the decided band, so a
        sustained case from the other side can still carry them across."""
        if stance != self.undecided_id and stance not in beliefs.utilities:
            return
        if stance == self.undecided_id:
            self._bring_even(beliefs)
            delta, note = 0.0, note or "still on the fence"
        else:
            if self.readout(beliefs).stance == stance:
                return
            lead = max(beliefs.utilities.values()) - beliefs.utilities[stance]
            need = lead + UNDECIDED_MARGIN + (0.01 if soft else 0.05)
            delta = self._own_share(need)
            self.push(beliefs, stance, delta)
            note = note or "settled on it after thinking it over"
        beliefs.ledger.append(
            LedgerEntry(
                round=round_num,
                kind="reflection",
                ref=ref,
                option=stance,
                delta=round(delta, 4),
                note=note,
            )
        )

    # ── Pushes ───────────────────────────────────────────────────────────

    def _own_share(self, gain: float) -> float:
        """The push that moves an option ``gain`` ahead of the others."""
        n = len(self.option_ids)
        return gain * (n - 1) / n if n > 1 else gain

    def push(self, beliefs: Beliefs, option: str, delta: float, source: str | None = None) -> None:
        """Move one option by ``delta`` and the rest the other way, and remember
        who argued for what: a fence-sitter needs more than one such source."""
        if option not in beliefs.utilities or delta == 0.0:
            return
        others = [o for o in beliefs.utilities if o != option]
        beliefs.utilities[option] += delta
        for o in others:
            beliefs.utilities[o] -= delta / len(others)
        if source and abs(delta) > C.SOURCE_FLOOR:
            for o in [option] if delta > 0 else others:
                known = beliefs.sources.setdefault(o, [])
                if source not in known:
                    known.append(source)
                    del known[:-_SOURCES_KEPT]

    def toward(self, option: str, delta: float, stance: str) -> float:
        """How far a recorded push carried someone toward ``stance``."""
        if option == stance:
            return delta
        return -delta / max(1, len(self.option_ids) - 1)

    def apply_news(
        self,
        agent: AgentState,
        news,
        round_num: int,
        ref: str,
        *,
        salience: dict[str, float] | None = None,
    ) -> tuple[list[LedgerEntry], dict]:
        """A headline lands. Returns (entries, derived reaction {impact, emotion})."""
        if agent.beliefs is None:
            return [], {"impact_on_vote": "no_effect", "emotional_response": "indifferent"}
        b = agent.beliefs
        before = self.readout(b)
        held = dict(b.utilities)
        headline = getattr(news, "headline", "") or ""
        landed: list[tuple[str | None, LedgerEntry]] = []
        for issue, option, strength in self._news_effects(news):
            if option not in b.utilities:
                continue
            delta = C.NEWS_GAIN * b.traits.get("media_diet", C.DEFAULT_MEDIA_DIET) * strength
            delta *= C.NEWS_ISSUE_FLOOR + (b.weights.get(issue, 0.0) if issue else 0.0)
            if before.top is not None and option != before.top and delta > 0:
                delta *= C.CONFIRMATION
            if salience and issue:
                delta *= C.SALIENCE_FLOOR + C.SALIENCE_GAIN * salience.get(issue, 0.0)
            delta *= self.attention
            self.push(b, option, delta, source=ref)
            entry = LedgerEntry(
                round=round_num,
                kind="news",
                ref=ref,
                option=option,
                delta=round(delta, 4),
                note=headline[:160],
            )
            landed.append((issue, entry))
        entries = [entry for _, entry in landed]
        if entries:
            b.evidence += 1
            b.ledger.extend(entries)
        grim = getattr(news, "grim", False) or any(e.delta < 0 for e in entries)
        return entries, self._news_reaction(b, before, held, landed, grim)

    def _news_effects(self, news) -> list[tuple[str | None, str, float]]:
        effects = [
            (getattr(e, "issue", None), getattr(e, "option", ""), float(getattr(e, "delta", 0.0)))
            for e in getattr(news, "effects", []) or []
        ]
        if effects or getattr(news, "neutral", False):
            return effects
        # An unscripted headline favors whichever option is most aligned on its
        # issue. Two that stand for it alike gain nothing on each other.
        text = f"{getattr(news, 'headline', '')} {getattr(news, 'description', '') or ''}"
        issue = self.match_issue(text)
        if not issue:
            return []
        stands = {o: round(self.alignment[o].get(issue, 0.0), 6) for o in self.option_ids}
        most = max(stands.values())
        ahead = [o for o in stands if stands[o] == most]
        return [(issue, ahead[0], 0.3)] if most >= 0.5 and len(ahead) == 1 else []

    @staticmethod
    def _news_reaction(
        b: Beliefs, before: Readout, held: dict[str, float], landed: list, grim: bool
    ) -> dict[str, str]:
        """What a headline did to someone, read off their old favourite against
        its strongest rival before and after everything in it had landed."""

        def lead(values: dict[str, float]) -> float:
            if before.top not in values:
                return 0.0
            rivals = [u for o, u in values.items() if o != before.top]
            return values[before.top] - max(rivals) if rivals else values[before.top]

        change = lead(b.utilities) - lead(held)
        if lead(b.utilities) <= -UNDECIDED_MARGIN:
            impact = "changes_mind"
        elif change >= C.MOVED:
            impact = "strengthens_current"
        elif change <= -C.MOVED:
            impact = "weakens_current"
        else:
            impact = "no_effect"
        top_issue = max(b.weights, key=lambda i: b.weights[i]) if b.weights else None
        # News that counts against somebody is bad news, whoever gains by it:
        # nobody is glad about the subsidies going because it proves them right.
        hit_home = any(
            issue == top_issue
            and (abs(e.delta) >= 0.1 if grim else e.option != before.top and e.delta >= 0.1)
            for issue, e in landed
        )
        ranked = sorted(b.utilities.values(), reverse=True)
        if hit_home:
            emotion = "angry"
        elif impact == "weakens_current":
            emotion = "anxious"
        elif impact in ("strengthens_current", "changes_mind"):
            emotion = "anxious" if grim else "hopeful"
        elif len(ranked) > 1 and ranked[0] - ranked[1] < 0.05 and abs(change) > 1e-9:
            emotion = "confused"
        else:
            emotion = "indifferent"
        return {"impact_on_vote": impact, "emotional_response": emotion}

    def apply_event(
        self, agent: AgentState, option: str, delta: float, round_num: int, ref: str, note: str = ""
    ) -> LedgerEntry | None:
        """God's View or campaign event: a direct authored push."""
        if agent.beliefs is None or option not in agent.beliefs.utilities:
            return None
        self.push(agent.beliefs, option, delta, source=ref)
        agent.beliefs.evidence += 1
        entry = LedgerEntry(
            round=round_num,
            kind="god_view" if ref.startswith("god:") else "event",
            ref=ref,
            option=option,
            delta=round(delta, 4),
            note=note,
        )
        agent.beliefs.ledger.append(entry)
        return entry

    # ── Read-out ─────────────────────────────────────────────────────────

    def lot(self, who: str, option: str) -> str:
        """What stands in for chance between options that are level, for first
        place or for any other: who is asking, and what the option stands for."""
        return hashlib.sha256(f"{who}|{self._content_key.get(option, '')}".encode()).hexdigest()

    def _ranked(self, beliefs: Beliefs) -> list[tuple[str, float]]:
        rows = sorted(beliefs.utilities.items(), key=lambda kv: -kv[1])
        if len({u for _, u in rows}) < len(rows):
            rows.sort(key=lambda kv: (-kv[1], self.lot(beliefs.salt, kv[0])))
        return rows

    def readout(self, beliefs: Beliefs) -> Readout:
        ranked = self._ranked(beliefs)
        if not ranked:
            return Readout(self.undecided_id, 20, 0.0, None, None)
        top, u1 = ranked[0]
        second, u2 = ranked[1] if len(ranked) > 1 else (None, u1 - 1.0)
        margin = u1 - u2
        if not self._settled(beliefs, top, margin):
            confidence = clamp(
                C.UNDECIDED_CONF_BASE + C.UNDECIDED_CONF_SLOPE * margin,
                C.UNDECIDED_CONF_BASE,
                C.UNDECIDED_CONF_CAP,
            )
            return Readout(self.undecided_id, int(round(confidence)), margin, top, second)
        confidence = clamp(
            C.CONFIDENCE_BASE
            + C.CONFIDENCE_SPAN * math.tanh(margin / C.CONFIDENCE_SCALE)
            + C.EVIDENCE_BONUS * min(beliefs.evidence, C.EVIDENCE_CAP)
            + C.STREAK_CONF * math.tanh(beliefs.streak / 3.0),
            5,
            95,
        )
        return Readout(top, int(round(confidence)), margin, top, second)

    def _settled(self, beliefs: Beliefs, top: str, margin: float) -> bool:
        """Whether they would say they have decided on ``top``. Nobody does an
        about-face in one evening: a doubt has to outlast a night before they
        let go of a choice, and a new one has to."""
        if beliefs.last_top == top:
            return margin >= C.HOLD_BAND or not beliefs.wavering
        return margin >= UNDECIDED_MARGIN and (
            beliefs.last_top is None or self._slept_on_it(beliefs, top)
        )

    @staticmethod
    def _slept_on_it(beliefs: Beliefs, top: str) -> bool:
        """Coming round takes more than one voice, too."""
        heard = len(beliefs.sources.get(top, [])) >= C.SOURCES_TO_SETTLE
        return heard and beliefs.leaning in (None, top)

    def note_readout(self, beliefs: Beliefs, stance: str) -> None:
        """Track how long a stance has held: it firms confidence, and each time
        someone says where they stand it becomes a little more of who they are.
        Letting go of one also lets go of the people who argued for it."""
        decided = stance != self.undecided_id
        if decided:
            for o, home in beliefs.anchor.items():
                beliefs.anchor[o] = home + C.GROWS_IN * (beliefs.utilities[o] - home)
        if stance == beliefs.last_top:
            beliefs.streak += decided
        else:
            beliefs.streak = int(decided)
            if beliefs.last_top not in (None, self.undecided_id):
                beliefs.sources.pop(beliefs.last_top, None)
        beliefs.last_top = stance
        ranked = self._ranked(beliefs)
        beliefs.leaning = ranked[0][0] if ranked else None
        beliefs.wavering = decided and len(ranked) > 1 and ranked[0][1] - ranked[1][1] < C.HOLD_BAND

    def reachable_stances(self, beliefs: Beliefs, current: str) -> list[str]:
        """The stances a model may state for this resident right now: the one
        they hold, whatever the ledger itself reads, the fence if they are near
        it, and the option they have been leaning to for more than an evening.
        Everything else would be the model's opinion, not the resident's."""
        r = self.readout(beliefs)
        out = {current, r.stance}
        if r.margin <= C.REACHABLE_GAP:
            out.add(self.undecided_id)
        if r.top and self._slept_on_it(beliefs, r.top):
            out.add(r.top)
        return [s for s in [*self.option_ids, self.undecided_id] if s in out]

    # ── Long-run dynamics (called by the engine at beat boundaries) ────────

    def deadline_nudge(
        self, beliefs: Beliefs, round_num: int, rng, days_left_frac: float
    ) -> LedgerEntry | None:
        """Late deciders: with the vote days away, a fence-sitter who leans, and
        has heard more than one person say why, starts to go with it."""
        r = self.readout(beliefs)
        if r.stance != self.undecided_id or r.top is None:
            return None
        if not UNDECIDED_MARGIN * 0.25 <= r.margin < UNDECIDED_MARGIN:
            return None
        if not self._slept_on_it(beliefs, r.top):
            return None
        if rng.random() >= C.LATE_DECIDER_RATE * clamp(1.0 - days_left_frac, 0.0, 1.0):
            return None
        delta = self._own_share(UNDECIDED_MARGIN - r.margin + 0.02)
        self.push(beliefs, r.top, delta)
        entry = LedgerEntry(
            round=round_num,
            kind="reflection",
            ref="persona:deadline",
            option=r.top,
            delta=round(delta, 4),
            note="with the vote days away, going with the lean I already had",
        )
        beliefs.ledger.append(entry)
        return entry

    def end_of_beat(self, beliefs: Beliefs) -> None:
        """Drift: every push eases back toward who the resident is."""
        if not beliefs.anchor:
            beliefs.anchor = dict(beliefs.utilities)
            return
        for o, u in beliefs.utilities.items():
            home = beliefs.anchor.get(o, u)
            beliefs.utilities[o] = home + (u - home) * (1.0 - C.DRIFT)

    # ── Ballot ───────────────────────────────────────────────────────────

    def ballot(self, agent: AgentState, rng, round_num: int) -> Ballot:
        """What goes in the box: the margin first, then the stance last stated,
        then party, then the first instinct, else blank. ``how`` records which."""
        b, defn, current = agent.beliefs, agent.definition, agent.current_opinion
        r = self.readout(b) if b is not None else None
        traits = b.traits if b is not None else self.traits_for(defn)
        confidence = int(current.confidence if current else (r.confidence if r else 30))
        turnout = defn.turnout
        if turnout is None:
            turnout = clamp(
                C.TURNOUT_BASE
                + C.TURNOUT_CONF * confidence / 100.0
                + C.TURNOUT_REGISTERED * traits.get("registered", 0.0),
                C.TURNOUT_FLOOR,
                C.TURNOUT_CEIL,
            )
        if rng.random() > turnout:
            choice, how = None, "stayed_home"
        else:
            choice, how = self.choice(agent)
        return Ballot(option=choice, confidence=confidence, how=how, round=round_num)

    def choice(self, agent: AgentState) -> tuple[str | None, str]:
        """The option they would mark today, and what it rests on."""
        b, defn, current = agent.beliefs, agent.definition, agent.current_opinion
        r = self.readout(b) if b is not None else None
        if r is not None and r.stance != self.undecided_id:
            return r.stance, "held"
        if current and current.candidate != self.undecided_id:
            return current.candidate, "stuck"
        if r is not None and r.top and r.margin >= UNDECIDED_MARGIN:
            return r.top, "leaning"
        traits = b.traits if b is not None else self.traits_for(defn)
        if traits.get("party_loyalty", 0.0) >= 0.3:
            # Of two with the same badge, the one they think more of.
            level = Beliefs(utilities=dict.fromkeys(self.option_ids, 0.0), salt=defn.name)
            for o, _ in self._ranked(b or level):
                if self.party_pull(defn, o) >= C.PARTY_SAME:
                    return o, "party"
        if defn.initial_lean in self.option_ids:
            return defn.initial_lean, "first_instinct"
        return None, "blank"
