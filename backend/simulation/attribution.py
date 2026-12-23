"""
Attribution: the bridge between a resident's own account of why they moved
and the engine's ledger of what actually pushed them.

* ``from_ledger`` - the causes of a read-out, read straight off the ledger:
  what points the way of the change comes first, strongest first.
* ``validate_influences`` - keep only a model's citations that exist, clamp
  their weights, and fill from the ledger when it cites nothing.
* ``held_against`` - the strongest thing said against a view somebody kept.
* ``build_digest`` - the reflection prompt section: what has reached them
  since the last read-out, with bracketed ids they may cite.
"""

from __future__ import annotations

from dataclasses import dataclass

from backend.core.types import AgentState, HeldAgainst, InfluenceRef, LedgerEntry

from . import constants as C
from .influence import InfluenceModel

DIGEST_CHAR_CAP = 1400
MAX_INFLUENCES = 6
SETTLED_BACK = "settled back to what mattered all along"

_KIND_BY_PREFIX = {
    "conv": "conversation",
    "news": "news",
    "gossip": "gossip",
    "persona": "persona",
    "god": "god_view",
    "event": "event",
    "seed": "seed",
}


def _kind_for_ref(ref: str) -> str:
    return _KIND_BY_PREFIX.get(ref.split(":", 1)[0], "persona")


# ── Reading causes off the ledger ──────────────────────────────────────────


def _support(model: InfluenceModel, e: LedgerEntry, new: str, old: str | None) -> float:
    """How far one push carried someone from ``old`` toward ``new``."""
    decided_before = old is not None and old != model.undecided_id
    if new == model.undecided_id:
        return -model.toward(e.option, e.delta, old) if decided_before else 0.0
    gain = model.toward(e.option, e.delta, new)
    if decided_before and old != new:
        gain -= model.toward(e.option, e.delta, old)
    return gain


@dataclass
class _Cause:
    ref: str
    net: float
    best: LedgerEntry


def _causes(
    agent: AgentState, model: InfluenceModel, since: int, new: str, old: str | None
) -> list[_Cause]:
    """One row per conversation or headline: its net effect, and the single
    push that did most of it (so a name and a reason always belong together)."""
    by_ref: dict[str, list[tuple[float, LedgerEntry]]] = {}
    for e in agent.beliefs.ledger if agent.beliefs else []:
        if e.round >= since and e.delta != 0.0:
            by_ref.setdefault(e.ref, []).append((_support(model, e, new, old), e))
    rows = []
    for ref, pushes in by_ref.items():
        net = sum(s for s, _ in pushes)
        if abs(net) < 1e-6:
            continue
        best = max(pushes, key=lambda row: row[0] if net > 0 else -row[0])[1]
        rows.append(_Cause(ref, net, best))
    # A person or a headline is a reason; "there was a town hall" is an occasion.
    rows.sort(key=lambda row: (row.net < 0, row.best.kind == "event", -abs(row.net), row.ref))
    return rows


def _as_influence(row: _Cause, strongest: float) -> InfluenceRef:
    return InfluenceRef(
        kind=_kind_for_ref(row.ref),  # type: ignore[arg-type]
        ref=row.ref,
        agent_id=row.best.agent_id,
        direction="toward" if row.net > 0 else "away",
        weight=round(min(1.0, abs(row.net) / strongest), 3),
        note=row.best.note[:160],
        argument_id=row.best.argument_id,
        how=row.best.how,
    )


def from_ledger(
    agent: AgentState,
    model: InfluenceModel,
    since_round: int,
    new_stance: str,
    old_stance: str | None = None,
    limit: int = MAX_INFLUENCES,
) -> list[InfluenceRef]:
    """What moved someone, by the ledger alone. When a mind has changed, the
    first cause always points the way of the change: if nothing since the last
    read-out does, look back a few days, and if nothing there does either they
    have simply settled back to who they are."""
    if agent.beliefs is None:
        return []
    changed = old_stance is not None and old_stance != new_stance
    rows = _causes(agent, model, since_round, new_stance, old_stance)
    if changed and not any(row.net > 0 for row in rows):
        earlier = max(0, since_round - C.LOOK_BACK_BEATS)
        rows = [
            r for r in _causes(agent, model, earlier, new_stance, old_stance) if r.net > 0
        ] or rows
    toward = [row for row in rows if row.net > 0]
    out = []
    if changed and not toward:
        out.append(
            InfluenceRef(
                kind="persona",
                ref=model.persona_ref(agent.definition),
                weight=0.5,
                note=SETTLED_BACK,
            )
        )
    strongest = max((abs(row.net) for row in rows), default=1.0)
    out.extend(_as_influence(row, strongest) for row in rows)
    return out[:limit]


def what_turned(model: InfluenceModel, agent: AgentState, round_num: int) -> LedgerEntry | None:
    """What somebody said that changed their mind, if it is recent enough to
    ask them about and an argument did it."""
    pairs = zip(agent.opinions[:-1], agent.opinions[1:], strict=True)
    changes = [(b, a) for b, a in pairs if b.candidate != a.candidate]
    if not changes:
        return None
    before, after = changes[-1]
    if round_num - after.round_number > C.CURIOUS_BEATS:
        return None
    since = max(0, after.round_number - C.LOOK_BACK_BEATS)
    rows = _causes(agent, model, since, after.candidate, before.candidate)
    return next((r.best for r in rows if r.net > 0 and r.best.argument_id), None)


def held_against(agent: AgentState, model: InfluenceModel, since_round: int) -> HeldAgainst | None:
    """They heard the other side and stayed: the point that came closest."""
    stance = agent.current_opinion.candidate if agent.current_opinion else model.undecided_id
    if agent.beliefs is None or stance == model.undecided_id:
        return None
    against = [
        (model.toward(e.option, e.delta, stance), e)
        for e in agent.beliefs.ledger
        if e.round >= since_round and e.kind == "conversation" and e.delta != 0.0
    ]
    worst = min(against, key=lambda row: row[0], default=(0.0, None))
    if worst[1] is None or worst[0] >= 0.0:
        return None
    entry = worst[1]
    return HeldAgainst(
        agent_id=entry.agent_id, argument_id=entry.argument_id, note=entry.note[:160]
    )


# ── A model's own citations ────────────────────────────────────────────────


def known_refs(agent: AgentState, since_round: int) -> set[str]:
    """Refs the resident can cite: every ledger entry since the window opened,
    and anything their memory of it points at."""
    out = {
        e.ref
        for e in (agent.beliefs.ledger if agent.beliefs else [])
        if e.round >= since_round or e.kind == "seed"
    }
    for record in agent.memory_records:
        if record.round >= since_round:
            out.update(record.refs)
    return out


def validate_influences(
    cited: list[dict] | None,
    agent: AgentState,
    model: InfluenceModel,
    since_round: int,
    new_stance: str,
    old_stance: str | None = None,
) -> tuple[list[InfluenceRef], bool]:
    """Keep the model's valid citations; fill from the ledger when it cites nothing.

    Returns (influences, cited_anything_valid).
    """
    known = known_refs(agent, since_round)
    ledger = {row.ref: row for row in _causes(agent, model, since_round, new_stance, old_stance)}
    out: list[InfluenceRef] = []
    for item in cited or []:
        if not isinstance(item, dict):
            continue
        ref = str(item.get("ref", "")).strip().strip("[]")
        if ref not in known or any(ref == i.ref for i in out):
            continue
        try:
            weight = float(item.get("weight", 0.5))
        except (TypeError, ValueError):
            weight = 0.5
        direction = item.get("direction", "toward")
        row = ledger.get(ref)
        out.append(
            InfluenceRef(
                kind=_kind_for_ref(ref),  # type: ignore[arg-type]
                ref=ref,
                agent_id=row.best.agent_id if row else None,
                direction=direction if direction in ("toward", "away") else "toward",
                weight=max(0.0, min(1.0, weight)),
                note=str(item.get("note") or (row.best.note if row else ""))[:160],
                argument_id=row.best.argument_id if row else None,
                how=row.best.how if row else None,
            )
        )
        if len(out) >= MAX_INFLUENCES:
            break
    if not out:
        return from_ledger(agent, model, since_round, new_stance, old_stance), False
    if old_stance not in (None, new_stance) and not any(i.direction == "toward" for i in out):
        # A change needs a cause that points its way; the ledger has one.
        out = [*from_ledger(agent, model, since_round, new_stance, old_stance)[:1], *out]
    out.sort(key=lambda i: (i.direction == "away", -i.weight))
    return out[:MAX_INFLUENCES], True


# ── The reflection window as prompt text ───────────────────────────────────

_HOW_TO_CITE = (
    "In `influences`, cite only the bracketed ids above that changed or confirmed your view; "
    "leave it empty if nothing did. Put one repeatable sentence in `reason`."
)


def build_digest(
    agent: AgentState,
    since_round: int,
    model: InfluenceModel | None,
    latest_round: int,
    option_order: list[str] | None = None,
    open_question: str | None = None,
) -> str:
    """What has reached them since they last thought it over, with the ids they
    may cite. ``option_order`` is the resident's own: no option leads for all."""
    lines = ["WHAT HAS REACHED YOU SINCE YOU LAST THOUGHT IT OVER"]
    records = [r for r in agent.memory_records if r.round >= since_round]
    if not records:
        lines.append("- Nothing new.")
    room = DIGEST_CHAR_CAP - len(_HOW_TO_CITE) - 2
    by_round: dict[int, list] = {}
    for r in records:
        by_round.setdefault(r.round, []).append(r)
    for round_num in sorted(by_round):
        items = by_round[round_num]
        # The latest beat in full; from earlier ones, the two that mattered most.
        if round_num < latest_round:
            items = sorted(items, key=lambda r: -r.salience)[:2]
        lines.extend(f"- {f'[{r.refs[0]}] ' if r.refs else ''}{r.text}" for r in items)
    tail = []
    if open_question:
        tail.extend(["", "A POINT YOU HAVE NOT ANSWERED", f"- {open_question}"])
    if agent.beliefs is not None and model is not None:
        tail.extend(_where_options_stand(agent, model, option_order or model.option_ids))
    # Older news gives way first; what they care about and how to cite stay.
    room -= sum(len(line) + 1 for line in tail)
    while len(lines) > 2 and sum(len(line) + 1 for line in lines) > room:
        lines.pop(1)
    return "\n".join([*lines, *tail, "", _HOW_TO_CITE])[:DIGEST_CHAR_CAP]


def _where_options_stand(agent: AgentState, model: InfluenceModel, order: list[str]) -> list[str]:
    names = model.scenario.option_label
    rows = []
    for issue, weight in sorted(agent.beliefs.weights.items(), key=lambda kv: -kv[1])[:3]:
        stands = []
        for option in order if weight > 0 else []:
            value = model.alignment.get(option, {}).get(issue, 0.0)
            if value:
                word = "for" if value >= 0.5 else "against" if value <= -0.5 else "mixed"
                stands.append(f"{names.get(option, option)}: {word}")
        if stands:
            rows.append(f"- {model.issue_label(issue)}: {', '.join(stands)}")
    return ["", "WHERE THE OPTIONS STAND ON WHAT YOU CARE ABOUT", *rows] if rows else []
