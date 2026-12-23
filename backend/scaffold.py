"""
What ``township new-scenario`` and ``township new-agent`` write.

The smallest package that loads, runs, and shows an author where everything
goes: two options with a reason for and against each, one town, two residents
who know each other. Every word of it is meant to be replaced.
"""

from __future__ import annotations

import json
import os
import tempfile
from pathlib import Path

TOWN_ID = "townsville"

TOWN = {
    "name": "Townsville",
    "tagline": "A town deciding together",
    "accent_color": "#7A9E7E",
    "demographics": {"population": 1000},
    "character": "A small template town. Replace with your own texture.",
    "landmarks": [
        {
            "name": "Town Hall",
            "x": 500,
            "y": 300,
            "width": 200,
            "height": 150,
            "color": "#8B7355",
            "type": "civic",
            "description": "Where the decision happens.",
        },
        {
            "name": "Main Street Cafe",
            "x": 200,
            "y": 500,
            "width": 150,
            "height": 100,
            "color": "#C9A66B",
            "type": "commercial",
            "description": "Where people actually talk.",
        },
    ],
}

#: Reasons are what moves people, so each option starts with one to give and
#: one to answer. ``township scenarios`` says when one side has more than the other.
OPTIONS = {
    "option-a": {
        "name": "Option A",
        "summary": "Do it now, and pay for it now.",
        "alignment": {"future": 0.8, "cost": -0.3},
        "arguments": [
            {
                "id": "now",
                "issue": "future",
                "kind": "principle",
                "short": "Do it while we can",
                "claim": "Waiting makes it harder, and the town has already waited.",
                "say": [
                    "We’ve been waiting on this since I moved here.",
                    "Waiting won’t make it easier. It’ll only get later.",
                ],
                "answers": {
                    "option-b.bills": [
                        "The bill comes either way. This way we get something for it."
                    ]
                },
            },
            {
                "id": "price",
                "issue": "cost",
                "kind": "number",
                "against": True,
                "short": "It costs more this year",
                "claim": "Option A costs the town more in its first year.",
                "say": [
                    "Ask what it costs this year. Nobody likes the answer.",
                    "Somebody has to pay for it, and I know who.",
                ],
                "answers": {
                    "option-a.now": ["We waited because we couldn’t afford it. We still can’t."]
                },
            },
        ],
    },
    "option-b": {
        "name": "Option B",
        "summary": "Hold off, and keep the bills where they are.",
        "alignment": {"cost": 0.8, "future": -0.3},
        "arguments": [
            {
                "id": "bills",
                "issue": "cost",
                "kind": "number",
                "short": "Keep the bills down",
                "claim": "Option B leaves household bills where they are.",
                "say": [
                    "My bills went up twice this year. Somebody go first and stop.",
                    "I’d like one year where nothing goes up.",
                ],
                "answers": {"option-a.now": ["I can wait. I can’t pay."]},
            },
            {
                "id": "later",
                "issue": "future",
                "kind": "principle",
                "against": True,
                "short": "It only puts it off",
                "claim": "Option B leaves the problem for later, when it will be bigger.",
                "say": [
                    "Waiting isn’t a plan. It’s a calendar.",
                    "We’d be standing here again in five years, older.",
                ],
                "answers": {"option-b.bills": ["They’ll go up later, all at once."]},
            },
        ],
    },
}


def scenario_json(scenario_id: str) -> dict:
    return {
        "id": scenario_id,
        "title": scenario_id.replace("-", " ").title(),
        "question": "What should the town decide? (Edit scenario.json to frame your question.)",
        "kind": "vote",
        "options": [
            {"id": "option-a", "name": "Option A", "label": "Option A", "color": "#4A8FBF"},
            {"id": "option-b", "name": "Option B", "label": "Option B", "color": "#C0792A"},
        ],
        "undecided": {"id": "undecided", "label": "Undecided", "color": "#D1D5DB"},
        "issues": [
            {"id": "future", "label": "The town’s future", "keywords": ["future", "families"]},
            {"id": "cost", "label": "What it costs", "keywords": ["tax", "bill", "afford"]},
        ],
        "dates": {
            "decision_day": "2026-12-01",
            "prose": "The town decides on December 1, 2026.",
        },
        "context_md": (
            "You are a resident of Townsville. The community faces a decision "
            "between Option A and Option B on December 1, 2026."
        ),
        "context_short_md": "Townsville decides between Option A and Option B on December 1, 2026.",
        "responsible_use": {
            "core_notice": (
                "Township is a simulation, not a poll. Its outputs do not measure "
                "real public opinion and must never be presented as if they do."
            ),
            "residents_notice": (
                "Residents in this scaffold are fictional characters created for simulation."
            ),
            "subjects_notice": (
                "Replace this scaffold notice with accurate context and sourcing for any "
                "people, places, or institutions your scenario references."
            ),
            "outputs_notice": (
                "Outputs are synthetic scenario results, not measurements, predictions, "
                "or evidence about real people."
            ),
        },
        "round_plan": [
            {"round": 0, "phases": ["seed"], "clock": "08:00"},
            {"round": 1, "phases": ["converse", "opinion"], "clock": "12:00"},
            {"round": 2, "phases": ["converse", "opinion", "decide"], "clock": "18:00"},
        ],
        "news": [],
        "weather_schedule": ["clear", "cloudy", "clear"],
        "gossip_rounds": [],
        "town_order": [TOWN_ID],
    }


def persona_md(
    name: str,
    town: str,
    lean: str,
    description: str,
    occupation: str,
    *,
    knows: str | None = None,
    stops: tuple[str, str] = ("Main Street Cafe", "Town Hall"),
    says: dict | None = None,
) -> str:
    """A persona file with every part an author is likely to want."""
    import frontmatter

    metadata = {
        "name": name,
        "town": town,
        "description": description,
        "age": 45,
        "occupation": occupation,
        "household": "Lives locally.",
        "income_bracket": "~$60k",
        "language": "English",
        "political_registration": "unaffiliated",
        "initial_lean": lean,
        "top_concerns": ["the town's future", "keeping taxes reasonable"],
        "routine": [
            {"time": "09:00", "location": stops[0], "activity": "Morning coffee and talk"},
            {"time": "14:00", "location": stops[1], "activity": "Errands and gossip"},
        ],
        "relationships": [
            {
                "agent": knows,
                "type": "neighbor",
                "strength": 0.5,
                "context": "They talk over the fence most mornings",
            }
        ]
        if knows
        else [],
        "idle_thoughts": ["I keep going back and forth on this decision."],
        "says": {"moves": says or {"wavering": ["I’ll know when I know."]}},
    }
    content = (
        f"You are {name}, a resident of the town. Write this persona in second person: "
        "their history, voice, worries, and what would change their mind. "
        "The richer this file, the better the deliberation."
    )
    return frontmatter.dumps(frontmatter.Post(content, **metadata)) + "\n"


def residents() -> dict[str, str]:
    """File name to persona, for the two people a new scenario starts with."""
    return {
        "first-resident.md": persona_md(
            "Alex Morgan",
            TOWN_ID,
            "option-a",
            "Longtime resident who backs Option A.",
            "Shop owner",
            knows="Riley Chen",
            says={
                "hold": ["I hear you. The shop still opens at nine, and I’m still for it."],
                "stuck": ["Ask me when the register’s closed."],
                "listen": ["Say that part again?"],
            },
        ),
        "second-resident.md": persona_md(
            "Riley Chen",
            TOWN_ID,
            "undecided",
            "Newer arrival still weighing both options.",
            "Teacher",
            knows="Alex Morgan",
            says={
                "ask": ["What would you tell my students?"],
                "listen": ["I’m writing that down."],
                "wavering": ["I could argue either side of this. I do, for a living."],
            },
        ),
    }


def write_scenario(target: Path, scenario_id: str) -> None:
    folders = {name: target / name for name in ("towns", "options", "agents")}
    for folder in (*folders.values(), folders["agents"] / TOWN_ID):
        folder.mkdir(parents=True)

    def put(path: Path, data: dict) -> None:
        path.write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")

    put(target / "scenario.json", scenario_json(scenario_id))
    put(folders["towns"] / f"{TOWN_ID}.json", TOWN)
    for option_id, data in OPTIONS.items():
        put(folders["options"] / f"{option_id}.json", data)
    for name, text in residents().items():
        (folders["agents"] / TOWN_ID / name).write_text(text, encoding="utf-8")


def publish_new_text(path: Path, text: str) -> None:
    """Atomically create a complete new file without overwriting a race winner."""
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, temporary = tempfile.mkstemp(dir=path.parent, prefix=f".{path.name}.", suffix=".tmp")
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as handle:
            handle.write(text)
            handle.flush()
            os.fsync(handle.fileno())
        os.link(temporary, path)
    finally:
        try:
            os.unlink(temporary)
        except FileNotFoundError:
            pass
