"""
The issue space: what a scenario's options differ on, and how free text (a
concern, a headline, a goal) finds its issue.

A scenario that declares ``issues`` gets exactly those. One that does not
gets the union of its options' ``positions``, slugified.
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field

# Generic vocabulary for scenarios without an `issues` block, and to widen
# authored keyword lists. Keys are engine synonyms only.
SYNONYMS: dict[str, list[str]] = {
    "healthcare": [
        "health",
        "medicare",
        "medicaid",
        "aca",
        "insurance",
        "premium",
        "hospital",
        "clinic",
        "prescription",
    ],
    "immigration": [
        "immigration",
        "immigrant",
        "ice",
        "deport",
        "border",
        "daca",
        "citizenship",
        "undocumented",
        "raid",
    ],
    "taxes": ["tax", "taxes", "property tax", "assessment", "salt", "levy", "millage"],
    "cost-of-living": [
        "rent",
        "cost of living",
        "grocer",
        "afford",
        "wage",
        "inflation",
        "prices",
        "housing",
    ],
    "jobs": [
        "job",
        "jobs",
        "layoff",
        "employer",
        "factory",
        "union",
        "labor",
        "labour",
        "small business",
        "payroll",
    ],
    "transit": [
        "transit",
        "train",
        "bus",
        "commut",
        "tunnel",
        "gateway",
        "traffic",
        "road",
        "bridge",
        "pothole",
    ],
    "education": ["school", "college", "tuition", "teacher", "student", "class size"],
    "safety": ["crime", "police", "safety", "fire", "emergency", "flood"],
    "environment": ["river", "park", "trail", "greenway", "flood", "water", "climate", "erosion"],
    "trust": ["fraud", "conviction", "corrupt", "trust", "honest", "scandal", "integrity"],
    "seniors": ["senior", "retire", "pension", "social security", "elder"],
    "budget": ["budget", "surplus", "bond", "debt", "deficit", "spending", "windfall", "reserve"],
    "heritage": ["heritage", "historic", "mill", "ruins", "landmark", "memory"],
    "development": [
        "develop",
        "downtown",
        "main street",
        "vacancy",
        "storefront",
        "tourism",
        "destination",
    ],
}

_WORD_RE = re.compile(r"[a-z][a-z0-9'-]*")
# Short keywords match whole words only. As plain substrings, "ice" finds
# itself in "price" and "police", "rent" in "parents" and "bus" in "business".
_SHORT = 5
# Written in capitals a short keyword is a name ("ICE", "ACA"), and says more
# about what a text is about than any ordinary word beside it.
_NAME_RE = re.compile(r"\b[A-Z]{2,5}\b")
_AS_A_NAME = 10
_ENDINGS = r"(?:s|es|ed|ing|ers?)?\b"


def slug(text: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-") or "issue"


@dataclass
class Issue:
    id: str
    label: str
    keywords: list[str] = field(default_factory=list)


def build_issues(scenario) -> list[Issue]:
    declared = getattr(scenario, "issues", None) or []
    if declared:
        out = []
        for spec in declared:
            keywords = list(spec.keywords)
            for word in _WORD_RE.findall(spec.label.lower()):
                if len(word) > 3 and word not in keywords:
                    keywords.append(word)
            keywords.extend(k for k in SYNONYMS.get(spec.id, []) if k not in keywords)
            out.append(Issue(id=spec.id, label=spec.label, keywords=keywords))
        return out
    seen: dict[str, Issue] = {}
    for option in scenario.config.options:
        data = scenario.options_data.get(option.id, {}) or {}
        for position in data.get("positions", []) or []:
            label = str(position.get("issue", "")).strip()
            if not label:
                continue
            issue_id = slug(label)
            if issue_id in seen:
                continue
            words = [w for w in _WORD_RE.findall(label.lower()) if len(w) >= 3]
            for key, synonyms in SYNONYMS.items():
                if key in issue_id or any(w in synonyms for w in words):
                    words.extend(k for k in synonyms if k not in words)
            seen[issue_id] = Issue(id=issue_id, label=label, keywords=words)
    # In an order of their own: a text that is about two of them equally is not
    # about the one whose option happens to be listed first.
    found = sorted(seen.values(), key=lambda issue: issue.id)
    # A package with nothing written yet still has the question itself.
    return found or [Issue(id="question", label="The question")]


class IssueIndex:
    """Finds the issue a piece of text is about, by its keywords."""

    def __init__(self, issues: list[Issue]) -> None:
        self._order = {issue.id: n for n, issue in enumerate(issues)}
        self._patterns: list[tuple[re.Pattern[str], str, str]] = []
        for issue in issues:
            for keyword in issue.keywords:
                word = re.escape(keyword)
                tail = _ENDINGS if len(keyword) <= _SHORT and keyword.isalpha() else ""
                self._patterns.append((re.compile(rf"\b{word}{tail}"), keyword, issue.id))
        self._seen: dict[str, str | None] = {}

    def words(self, text: str, issue_id: str) -> set[str]:
        """The keywords of one issue that a text uses."""
        low = text.lower()
        return {
            word for pattern, word, i in self._patterns if i == issue_id and pattern.search(low)
        }

    def match(self, text: str) -> str | None:
        """The best issue for free text, or None. Longer keywords count for more."""
        text = text or ""
        if text not in self._seen:
            self._seen[text] = self._find(text)
        return self._seen[text]

    def _find(self, text: str) -> str | None:
        low, names = text.lower(), {name.lower() for name in _NAME_RE.findall(text)}
        scores: dict[str, int] = {}
        for pattern, keyword, issue_id in self._patterns:
            if pattern.search(low):
                weight = len(keyword) + (_AS_A_NAME if keyword in names else 0)
                scores[issue_id] = scores.get(issue_id, 0) + weight
        if not scores:
            return None
        return max(scores, key=lambda i: (scores[i], -self._order[i]))
