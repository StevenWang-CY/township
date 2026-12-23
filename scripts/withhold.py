#!/usr/bin/env python3
"""Leave words out of a recording before it is published.

Residents are played by a language model, and a model will now and then hand a
real candidate a vote they never cast or a sentence they never said. So read a
recording before you publish it, list what has to go, and run

    python3 scripts/withhold.py --feed scenarios/<id>/demo/campaign_cache.json \\
        --list <list.json> [--write]

The list names an event by its index, a field, and the exact words. Without
an index, the field is looked up in the recording itself:

    [{"index": 412, "field": "text", "omit": ["The whole sentence."]},
     {"index": 413, "field": "takeaways.rosa-chen", "drop": true},
     {"index": 414, "field": "text", "name": "First Street Church", "as": "[our church]"},
     {"name": "First Street Church", "as": "[the church]"},
     {"index": 0, "field": "agents[3].occupation", "set": "Rabbi"}]

A sentence left out becomes "[…]", here and wherever else in the recording the
same words stand. One of under 40 characters could be anybody's, so it goes only
where you list it, and the other places are printed for you to look at. ``drop``
leaves out a whole field. ``name`` puts words in
square brackets in place of a real name, as an editor would: in one field, or
without one, everywhere the name still stands. ``set`` corrects what the package
itself says, such as a fact about a resident or a headline's text, and is refused
for anything somebody said. No event moves, and no word of anybody's is changed or
added without the brackets that say so. The interface tells readers what "[…]"
means. Keep the list to yourself: it repeats the claims.

Cut the recording's stories again afterwards (``npm run story`` in
``frontend/``). It stops at the first staged line that has lost its words.
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from collections import Counter
from collections.abc import Callable
from pathlib import Path
from typing import Any

LEFT_OUT = "[…]"
#: Words this long are nobody else's: leave them out wherever they stand.
REPEATED = 40
#: Fields that hold somebody's own words, or the record's account of them.
SAID = {"text", "reasoning", "note", "reason", "summary", "message", "takeaways"}

_AGAIN = re.compile(r"\[…\](?:\s*\[…\])+")
#: A scrap of the model's own markup that came through with a line.
_MARKUP = re.compile(r"\s*</?[a-z_]+(?: [a-z_]+=\"[^\"]*\")?>[\s\S]*$")


def keys(field: str) -> list[str | int]:
    """``new_opinion.influences[0].note`` as the steps that lead there. What
    follows ``takeaways.`` is one resident's id, whatever is in it."""
    out: list[str | int] = []
    while field:
        head, _, field = field.partition(".")
        name, *at = re.split(r"\[(\d+)\]", head)
        out.append(name)
        out += [int(n) for n in at if n]
        if name == "takeaways" and field:
            return [*out, field]
    return out


def _holder(feed: dict, entry: dict) -> tuple[Any, str | int]:
    *path, last = keys(entry["field"])
    at: Any = feed["events"][entry["index"]] if "index" in entry else feed
    for step in path:
        at = at[step]
    return at, last


def leave_out(text: str, words: str) -> str:
    """``text`` without ``words``, and a mark where they were."""
    return _AGAIN.sub(LEFT_OUT, text.replace(words, LEFT_OUT)).strip()


def _everywhere(node: Any, change: Callable[[str], str]) -> Any:
    if isinstance(node, str):
        return change(node)
    if isinstance(node, list):
        return [_everywhere(v, change) for v in node]
    if isinstance(node, dict):
        return {k: _everywhere(v, change) for k, v in node.items()}
    return node


def _where(entry: dict) -> str:
    if "field" not in entry:
        return "the recording"
    return f"event {entry['index']}, {entry['field']}" if "index" in entry else entry["field"]


def _find(feed: dict, entry: dict) -> tuple[Any, str | int, Any]:
    try:
        holder, key = _holder(feed, entry)
        return holder, key, holder[key]
    except (LookupError, TypeError) as err:
        raise ValueError(f"{_where(entry)}: no such field") from err


def _withhold_name(before: dict, feed: dict, entry: dict, tally: Counter) -> dict:
    """``feed`` with a stand-in for a name, wherever a sentence that holds it is
    still there. ``before`` says whether the entry was right to begin with."""
    name, stand_in = entry["name"], entry["as"]
    if not re.fullmatch(r"\[[^\[\]]+\]", stand_in):
        raise ValueError(f"{_where(entry)}: what stands in for a name goes in square brackets")

    def change(text: str) -> str:
        tally["names withheld"] += text.count(name)
        return text.replace(name, stand_in)

    held = _find(before, entry)[2] if "field" in entry else json.dumps(before, ensure_ascii=False)
    if name not in held:
        raise ValueError(f"{_where(entry)}: not in the recording, word for word: {name!r}")
    if "field" not in entry:
        return _everywhere(feed, change)
    holder, key = _holder(feed, entry)
    if not isinstance(holder, dict) or key in holder:
        holder[key] = change(holder[key])
    return feed


def withhold(feed: dict, entries: list[dict]) -> tuple[dict, Counter]:
    """The recording without the listed words, and a count of what was done.
    Raises ``ValueError`` when an entry does not match the recording."""
    before, feed = feed, json.loads(json.dumps(feed))
    tally: Counter = Counter()
    long: list[str] = []
    for e in entries:
        if "name" in e:
            continue
        where = _where(e)
        holder, key, was = _find(feed, e)
        if "set" in e:
            if SAID & {k for k in keys(e["field"]) if isinstance(k, str)}:
                raise ValueError(f"{where}: somebody's words can be left out, not replaced")
            holder[key] = e["set"]
            tally["facts corrected"] += 1
        elif e.get("drop"):
            if len(was) >= REPEATED:
                long.append(was)
            if "takeaways" in keys(e["field"]):
                del holder[key]
            else:
                holder[key] = LEFT_OUT
            tally["fields dropped"] += 1
        else:
            for words in sorted(e["omit"], key=len, reverse=True):
                if words not in was:
                    raise ValueError(f"{where}: not in the recording, word for word: {words!r}")
                if len(words) >= REPEATED:
                    long.append(words)
                holder[key] = leave_out(holder[key], words)
                tally["sentences left out"] += 1
    again = sorted(set(long), key=len, reverse=True)

    def change(text: str) -> str:
        for words in again:
            if words in text:
                text = leave_out(text, words)
                tally["repeats left out"] += 1
        clean = _MARKUP.sub("", text)
        tally["scraps of markup removed"] += clean != text
        return clean

    feed = _everywhere(feed, change)
    # Names go last: a sentence is looked for in the words it was said in.
    for e in entries:
        if "name" in e:
            feed = _withhold_name(before, feed, e, tally)
    return feed, tally


def traces(feed: dict, entries: list[dict], ends: int = 45) -> list[str]:
    """Where a piece of something left out may still be read: other fields quote
    a line, cut it short, or hold a sentence too short to be left out everywhere
    without asking. For a person to look at."""
    cut = {w for e in entries for w in e.get("omit", ())}
    pieces = {p: w for w in cut for p in (w[:ends], w[-ends:])}
    found = []

    def look(node: Any, path: str) -> None:
        if isinstance(node, str):
            found.extend(f"{path}: {p!r}" for p in pieces if p in node)
        elif isinstance(node, list):
            for i, v in enumerate(node):
                look(v, f"{path}[{i}]")
        elif isinstance(node, dict):
            for k, v in node.items():
                look(v, f"{path}.{k}" if path else k)

    look(feed, "")
    return found


def _as_before(raw: str, feed: dict) -> str:
    """The recording as text, laid out the way the file was."""
    if raw.startswith("{\n"):
        out = json.dumps(feed, ensure_ascii=False, indent=2)
    else:
        out = json.dumps(
            feed, ensure_ascii=False, separators=(", ", ": ") if '": ' in raw[:200] else (",", ":")
        )
    return out + ("\n" if raw.endswith("\n") else "")


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawTextHelpFormatter)
    ap.add_argument("--feed", type=Path, required=True, help="the recording to publish")
    ap.add_argument("--list", type=Path, required=True, help="what to leave out of it")
    ap.add_argument(
        "--write", action="store_true", help="save the recording (default: only report)"
    )
    args = ap.parse_args()

    raw = args.feed.read_text()
    before = json.loads(raw)
    entries = json.loads(args.list.read_text())
    try:
        after, tally = withhold(before, entries)
    except ValueError as err:
        sys.exit(f"withhold: {err}")
    assert [e["type"] for e in before["events"]] == [e["type"] for e in after["events"]]

    for what, n in tally.most_common():
        if n:
            print(f"{what:>24}: {n}")
    left = traces(after, entries)
    if left:
        print(f"\n{len(left)} pieces of what was left out can still be read:")
        print("\n".join(f"  {t}" for t in left))
    if args.write:
        args.feed.write_text(_as_before(raw, after))
        print(f"wrote {args.feed}")


if __name__ == "__main__":
    main()
