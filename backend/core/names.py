"""What people call each other: "Peggy", not 'Margaret "Peggy" O'Brien'."""

from __future__ import annotations

import re

_TITLES = {"rabbi", "father", "pastor", "imam", "sister", "reverend", "dr", "coach"}


def spoken_name(name: str) -> str:
    """The name a neighbor would use. A persona written as a couple answers to
    the first of the two, who does the talking."""
    first = re.split(r"\s*&\s*", name.strip())[0]
    nickname = re.search(r"[\"“]([^\"”]+)[\"”]", first)
    if nickname:
        return nickname.group(1)
    words = first.split()
    return words[0] if words else name


def known_as(name: str) -> str:
    """The name for someone who is being talked about. The same, except that a
    title needs a surname: "Rabbi" face to face, "Rabbi Goldstein" otherwise."""
    spoken = spoken_name(name)
    if spoken.rstrip(".").lower() not in _TITLES:
        return spoken
    surname = re.split(r"\s*&\s*", name.strip())[0].split()[-1]
    return spoken if surname == spoken else f"{spoken} {surname}"


def full_name(name: str) -> str:
    """The whole name, as a page prints it: "Peggy O'Brien", "Carmen and
    Alejandro Vargas"."""
    plain = re.sub(r"^.*?[\"“]([^\"”]+)[\"”]\s+", r"\1 ", name.strip())
    return re.sub(r"\s*&\s*", " and ", plain)


def also_called(name: str) -> set[str]:
    """Every first name, nickname or title a goal might use for this persona."""
    out = set()
    for person in re.split(r"\s*&\s*", name):
        out.update(re.findall(r"[\"“]([^\"”]+)[\"”]", person))
        words = [w for w in re.sub(r"[\"“”]", "", person).split() if w]
        while words and words[0].rstrip(".").lower() in _TITLES:
            words.pop(0)
        if words:
            out.add(words[0])
    return out
