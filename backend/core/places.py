"""Where something happened, the way a neighbor would say it: "at the library",
"in Hill Park", "on Elm Street", "at church".

The backend's twin of ``placePhrase`` in frontend/src/lib/story/words.ts. It goes
by the kind of place a name ends in and knows none by name, so a package may
call its places whatever it likes.
"""

from __future__ import annotations

import re

#: A place called only by its kind has no name: "Public Library" is the library.
_KIND = (
    r"(?:area|bakery|cafe|center|church|clinic|commons|courthouse|cul-de-sacs?|diner|factory|"
    r"fields|firehouse|gardens?|grocery|gym|hall|hospital|housing|library|mall|market|mill|"
    r"mosque|museum|office|pharmacy|pier|playground|pool|restaurant|school|station|stop|strip|"
    r"synagogue|temple|(?:business|corporate|industrial|office) park)"
)
_PLAIN = (
    r"(?:art|bus|city|commercial|community|county|elementary|farmers|fire|high|middle|old|post|"
    r"public|residential|sports|town|train|village)"
)
#: These describe a place without naming it, and keep their capital.
_PEOPLE = re.compile(
    r"\b(?:baptist|buddhist|catholic|chinese|greek|hindu|indian|irish|italian|jewish|korean|"
    r"lutheran|methodist|mexican|muslim|polish|portuguese|sikh|vietnamese)\b",
    re.IGNORECASE,
)
_NAMELESS = re.compile(rf"(?:(?:{_PLAIN}|{_PEOPLE.pattern}) )*{_KIND}", re.IGNORECASE)
#: Somewhere to be in, on or by, rather than at.
_BESIDE = (
    (re.compile(r"(?:area|cul-de-sacs?|gardens?)$"), "in"),
    (re.compile(r"strip$"), "on"),
    (re.compile(r"housing$"), "by"),
)

#: Places with a name of their own, by what it ends or begins with.
_NAMED = tuple(
    (re.compile(pattern), lead)
    for pattern, lead in (
        (r"\bBridge$", "on the"),
        (
            r"\b(?:Street|St|Road|Rd|Avenue|Ave|Boulevard|Blvd|Drive|Lane|Row|Highway)$"
            r"|^(?:Route|Highway) \d+",
            "on",
        ),
        (r"^(?:Lake|Pond)\b", "by"),
        (r"\b(?:River|Creek|Canal|Lake|Pond)$", "by the"),
        (r"\b(?:Park|Subdivision|Gardens?)$", "in"),
        # "At the Elm Street Diner", but "at Rosa's Diner".
        (r"^(?!.*['’]s ).*\b(?:Cafe|Diner|Firehouse|Library|Market|Museum|Ruins|Stop)$", "at the"),
    )
)


def place_phrase(place: str) -> str:
    """ "at the library", "in Hill Park", "on Elm Street"."""
    name = " ".join(place.split())
    if not name:
        return "around town"
    article = "the " if name.startswith("The ") else ""
    name = name.removeprefix("The ")
    if _NAMELESS.fullmatch(name):
        said = _PEOPLE.sub(lambda m: m.group().capitalize(), name.lower())
        if said in ("church", "school"):
            return f"at {said}"
        said = said.replace("public library", "library")
        lead = next((lead for kind, lead in _BESIDE if kind.search(said)), "at")
        return f"{lead} the {said}"
    lead = next((lead for pattern, lead in _NAMED if pattern.search(name)), "at")
    return f"{lead} {'' if lead.endswith('the') else article}{name}"
