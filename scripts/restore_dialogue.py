#!/usr/bin/env python3
"""Give a recording back the words the event stream clipped.

Runs recorded before December 2026 cut every spoken line to 150 characters as
it was published, so a replay showed residents breaking off mid-sentence. The
run's own day checkpoints kept each conversation whole. This script joins the
two: every clipped line in a recorded feed is replaced by the complete line
the same resident spoke in the same conversation of the same run.

Nothing is generated, reworded or added to what was said. A line is restored
only when the full text begins with exactly the clipped text and belongs to
the same speaker; anything without a match is left as recorded. Conversations
also gain the ids and takeaways the engine now publishes for new runs.

    python3 scripts/restore_dialogue.py \\
        --run runs/<run_id> --feed scenarios/<id>/demo/campaign_cache.json [--write]
"""

from __future__ import annotations

import argparse
import json
import re
from collections import Counter, defaultdict
from pathlib import Path

ELLIPSIS = "…"


def _rows(record: dict, names: dict[str, str]) -> list[tuple[str, str]]:
    """A stored dialogue as ``(agent_id, line)`` pairs. A line may itself hold
    newlines, so a row only starts where one of the two speakers is named
    (``Name:``, or ``Name (town):`` when two towns meet)."""
    speakers = {names[a]: a for a in record["agents"] if a in names}
    if not speakers:
        return []
    start = re.compile(r"^(" + "|".join(re.escape(n) for n in speakers) + r")(?: \([a-z-]+\))?: ", re.M)
    marks = list(start.finditer(record["dialogue"]))
    out = []
    for i, m in enumerate(marks):
        end = marks[i + 1].start() if i + 1 < len(marks) else len(record["dialogue"])
        out.append((speakers[m.group(1)], record["dialogue"][m.end() : end].strip()))
    return out


def load_run(run_dir: Path) -> tuple[dict[str, dict], dict[str, str]]:
    """Every conversation the run remembers, by id, and residents' names."""
    records: dict[str, dict] = {}
    names: dict[str, str] = {}
    for path in sorted((run_dir / "checkpoints").glob("day-*.json")):
        for roster in json.loads(path.read_text()).get("agent_states", {}).values():
            for agent in roster:
                names[agent["agent_id"]] = agent["definition"]["name"]
                for record in agent.get("conversations", []):
                    if record.get("id"):
                        records[record["id"]] = record
    return records, names


def _elsewhere(stem: str, spoken: list[str], reasons: list[str]) -> str | None:
    """A line said outside any open conversation: a reaction to a headline
    ("Re: <headline> - <reasoning>"), or a talk whose start fell outside the
    recording. Only an unambiguous match counts."""
    lead, sep, rest = stem.partition(" — ")
    if stem.startswith("Re: ") and sep:
        hits = {r for r in reasons if r.startswith(rest)}
        return f"{lead}{sep}{hits.pop()}" if len(hits) == 1 else None
    hits = {line for line in spoken if line.startswith(stem)}
    return hits.pop() if len(hits) == 1 else None


def restore(events: list[dict], records: dict[str, dict], names: dict[str, str]) -> Counter:
    """Restore ``events`` in place; returns what happened to each line."""
    tally: Counter = Counter()
    ids = {name: agent for agent, name in names.items()}
    rows = {cid: _rows(rec, names) for cid, rec in records.items()}
    open_talks: dict[str, str] = {}  # resident -> the conversation they are in
    members: dict[str, list[str]] = {}
    spoken: dict[str, list[str]] = defaultdict(list)
    for pairs in rows.values():
        for who, line in pairs:
            spoken[who].append(line)
    # A reaction to the news is spoken from the reasoning published beside it.
    reasons: dict[str, list[str]] = defaultdict(list)
    for e in events:
        if e["type"] == "news_reaction":
            reasons[e["reaction"]["agent_id"]].append(e["reaction"].get("reasoning") or "")

    for e in events:
        kind = e["type"]
        if kind == "conversation_started":
            talk = e["conversation"]
            members[talk["id"]] = talk["participants"]
            for agent in talk["participants"]:
                open_talks[agent] = talk["id"]
        elif kind == "conversation_ended":
            cid = e["conversation_id"]
            kept = (records.get(cid) or {}).get("key_takeaways") or {}
            takeaways = {ids[n]: t for n, t in kept.items() if n in ids and t}
            if takeaways:
                e["takeaways"] = takeaways
                tally["takeaways"] += 1
            for agent in members.pop(cid, []):
                if open_talks.get(agent) == cid:
                    del open_talks[agent]
        elif kind == "agent_speech":
            agent, text = e["agent_id"], e["text"]
            stem = text[:-1] if text.endswith(ELLIPSIS) else text
            cid = open_talks.get(agent)
            full = next(
                (line for who, line in rows.get(cid or "", []) if who == agent and line.startswith(stem)),
                None,
            )
            if full is not None:
                e["conversation_id"] = cid
            elif text.endswith(ELLIPSIS):
                full = _elsewhere(stem, spoken[agent], reasons[agent])
            if not text.endswith(ELLIPSIS):
                tally["complete already"] += 1
            elif full is None:
                tally["left as recorded"] += 1
            elif len(full) > len(stem):
                e["text"] = full
                tally["restored"] += 1
    return tally


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawTextHelpFormatter)
    ap.add_argument("--run", type=Path, required=True, help="the run directory the feed came from")
    ap.add_argument("--feed", type=Path, required=True, help="the recorded feed to restore")
    ap.add_argument("--write", action="store_true", help="save the feed (default: only report)")
    args = ap.parse_args()

    raw = args.feed.read_text()
    feed = json.loads(raw)
    records, names = load_run(args.run)
    before = json.loads(raw)["events"]
    tally = restore(feed["events"], records, names)

    # The recording may only have grown: same events, same order, and every
    # line still opens with exactly what was published.
    assert len(before) == len(feed["events"])
    for old, new in zip(before, feed["events"], strict=True):
        changed = {k for k in new if new[k] != old.get(k)}
        assert changed <= {"text", "conversation_id", "takeaways"}, changed
        if "text" in changed:
            assert new["text"].startswith(old["text"].removesuffix(ELLIPSIS))

    for what, n in tally.most_common():
        print(f"{what:>18}: {n}")
    out = json.dumps(feed, ensure_ascii=False, indent=2 if raw.startswith("{\n") else None)
    print(f"{'size':>18}: {len(raw) / 1e6:.2f} MB -> {len(out.encode()) / 1e6:.2f} MB")
    if args.write:
        args.feed.write_text(out + ("\n" if raw.endswith("\n") else ""))
        print(f"wrote {args.feed}")


if __name__ == "__main__":
    main()
