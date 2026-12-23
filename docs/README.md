# Township documentation

Index of project documentation. Topic guides live in this directory; project-wide
policies live at the repository root and are linked below. For the project overview
and quickstart, start with the [repository README](../README.md);
[CLAUDE.md](../CLAUDE.md), and [AGENTS.md](../AGENTS.md) with the same text, orient
coding agents (layout, commands, invariants).

## Guides

| Document | One-liner |
|----------|-----------|
| [design-language.md](design-language.md) | How Township looks, moves, sounds and speaks, and why: read it before adding a screen, a prop or a sentence |
| [architecture.md](architecture.md) | How the pieces fit — scenario package → simulation engine → event stream → frontend — plus the social model (how residents meet, talk and change their minds), the wire contract, prompt assembly, and design decisions |
| [api.md](api.md) | The full REST + WebSocket reference, with current request/response shapes and trimmed illustrative examples |
| [scenario-format.md](scenario-format.md) | The full scenario package spec — `scenario.json`, towns, options, personas, news beats, validation — with both shipped packages as worked examples |
| [persona-authoring.md](persona-authoring.md) | Writing a resident: every frontmatter field, the craft of voice and ambivalence, the ethics rules, and the submission checklist |
| [persona-template.md](persona-template.md) | A complete, annotated, lint-passing persona to copy from |
| [deployment.md](deployment.md) | Running Township: local dev, environment variables, the provider matrix, Docker, reverse proxies, and cost guardrails |
| [faq.md](faq.md) | Short answers on cost, keys, models, memory, licensing, and what Township is not |
| [nj11-retrospective.md](nj11-retrospective.md) | The one-day NJ-11 recording beside the certified April 2026 results: an error analysis of what the simulation got right and wrong |
| [ROADMAP.md](../ROADMAP.md) | What comes after v0.1: reproducible experiments, deeper social dynamics, creator tooling, accessibility, and explicit non-goals |

[`CONTRIBUTING.md`](../CONTRIBUTING.md) is the on-ramp for all three contribution
paths (personas, scenarios, engine/frontend work).
[`docs/media/`](media/README.md) holds the README hero, social preview, product captures, and the
project's reusable [brand kit](media/brand/README.md).
The map-generation pipeline has its own guide at
[`scripts/mapgen/README.md`](../scripts/mapgen/README.md), and the scripts behind the
pictures at [`scripts/capture/README.md`](../scripts/capture/README.md).

## Policies and notices

| Document | One-liner |
|----------|-----------|
| [RESPONSIBLE_USE.md](../RESPONSIBLE_USE.md) | What Township is and is not — simulation, not a poll — and the disclaimer that ships with every scenario |
| [THIRD_PARTY_NOTICES.md](../THIRD_PARTY_NOTICES.md) | Licenses and provenance for the art, fonts and software that came from somebody else |
| [SECURITY.md](../SECURITY.md) | How to report vulnerabilities; fixes land on `main` only |
| [CODE_OF_CONDUCT.md](../CODE_OF_CONDUCT.md) | Community standards, including how political topics are handled in this repo |
