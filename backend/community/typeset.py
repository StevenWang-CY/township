"""Real punctuation for lines people wrote with a keyboard."""

from __future__ import annotations

import re
from functools import lru_cache

_RULES: tuple[tuple[re.Pattern[str], str], ...] = tuple(
    (re.compile(pattern), out)
    for pattern, out in (
        (r"\.\.\.", "…"),
        (r"\s+", " "),
        # Apostrophes: inside a word, before a year, after a plural, for a dropped letter.
        (r"(?<=\w)'(?=\w)", "’"),
        (r"'(?=\d0s|\d\d\b)", "’"),
        (r"'(?=(?:em|til|cause|round|bout|n)\b)", "’"),
        (r"(?<=[sS])'(?=[\s.,;:!?]|$)", "’"),
        # Quotation marks open after a space or a bracket and close otherwise.
        (r'(^|[\s(\[‘“])"', r"\1“"),
        (r'"', "”"),
        (r"(^|[\s(\[“])'", r"\1‘"),
        (r"'", "’"),
        # A quotation that ends in its own mark needs no other.
        (r"(?<=[?!…])[.,](?=”)", ""),
    )
)


_WHOLE = re.compile(r'"([^"]+)"|“([^“”]+)”', re.DOTALL)


def unwrapped(text: str) -> str:
    """Without the quotation marks a model may put round the whole of a line."""
    whole = _WHOLE.fullmatch(text.strip())
    return (whole[1] or whole[2]).strip() if whole else text


@lru_cache(maxsize=16384)
def typeset(text: str) -> str:
    """Curly quotes, one ellipsis character, single spaces. Words untouched."""
    text = text.strip()
    for pattern, out in _RULES:
        text = pattern.sub(out, text)
    return text
