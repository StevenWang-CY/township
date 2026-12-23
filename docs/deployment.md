# Deployment

Township runs three ways: bare-metal for development, a single Docker container for
demos and small deployments, and docker-compose for containerized development. All
three work with **zero API keys** thanks to the deterministic mock provider — add
credentials only when you want real LLM deliberation.

## Local development

```bash
make install   # the backend with uv (pip without it) + frontend npm ci
make dev       # backend on :8001 + Vite on :5173; Ctrl-C stops both
```

Open http://localhost:5173. The Vite dev server proxies `/api` to
`http://localhost:8001` and `/ws` to `ws://localhost:8001` (see
`frontend/vite.config.ts`), so the browser only ever talks to :5173.

One side at a time: `make dev-backend` (uvicorn with auto-reload; use
`PORT=9000 make dev-backend` to move it) or `make dev-frontend`. The zero-key path is `make demo`
(it builds the interface and serves it at `/` with the mock provider), then
`make sim` to start a run — `TOWN=dover make sim` for a single town.

`make install` also installs a console script. With `uv` it is in `.venv`, so
activate that environment or write `uv run township`:

```bash
township serve --port 8001 --provider mock   # same server, CLI flags for SCENARIO/LLM_PROVIDER
township run --scenario millbrook-budget --provider mock   # headless run, prints the recap
```

`township serve` binds to `127.0.0.1` by default. Pass `--host 0.0.0.0` only when
you deliberately want network access and have put authentication in front of the
otherwise unauthenticated API. Containers listen on `0.0.0.0` internally, while
the examples and Compose publish their ports only on host loopback.

## Environment variables

Copy `.env.example` to `.env` and fill in what you need. Everything is
**server-side** — never prefix these with `VITE_`; the frontend never sees them.
Township loads the current directory's `.env` first, then a source checkout's
root `.env`, without overriding variables already exported by your shell.

| Variable | Default | Purpose |
|---|---|---|
| `LLM_PROVIDER` | auto-detect | Force a provider: `bedrock`, `anthropic`, `claude-cli`, `openai`, `openrouter`, `ollama`, `lmstudio`, `mock`. Unset, the factory picks from whichever key is present, then an installed `claude` CLI, and falls back to mock — loudly |
| `TOWNSHIP_NO_CLI_AUTODETECT` | unset | `1` keeps auto-detection from using an installed `claude` CLI, and with it your Claude subscription |
| `SCENARIO` | `nj11-2026` | Which scenario package under `scenarios/` to load (`millbrook-budget` also ships) |
| `AWS_BEARER_TOKEN_BEDROCK` | — | Bedrock API key (bearer-token auth); the standard AWS credential chain (SigV4) is the fallback |
| `AWS_REGION` | `us-east-2` | Region hosting the Bedrock cross-region inference profile |
| `BEDROCK_MODEL_ID` | `us.anthropic.claude-sonnet-4-5-20250929-v1:0` | Bedrock model override |
| `BEDROCK_CACHE_SYSTEM` | `0` | Experimental whole-system-block prompt caching; `1` enables after you verify cache reads for your workload |
| `ANTHROPIC_CACHE_SYSTEM` | `0` | Direct-Anthropic equivalent of `BEDROCK_CACHE_SYSTEM` |
| `LLM_MAX_CONCURRENT` | `10`, or `4` for `claude-cli` | Maximum provider calls in flight |
| `CLAUDE_CLI_MODEL` | `claude-sonnet-5` | Model id the `claude-cli` provider passes to the Claude Code CLI (use a full id; the `sonnet` alias resolves differently across CLI builds) |
| `TOWNSHIP_BEAT_PAUSE_S` | `6` on the API server, `0` for the CLI and tests | The least a beat lasts at 1×, in seconds. A live beat lasts long enough to hear its longest conversation, so a town that is talking takes longer than this; the transport's speed divides both. `0` turns pacing off |
| `LLM_BUDGET_USD` | unset | Stop a paid run cleanly before the beat that would pass this spend, be it the first (`--budget` on the CLI, `budget_usd` in the start request). The mock, `claude-cli`, `ollama` and `lmstudio` bill nothing per call and never stop for it |
| `TOWNSHIP_SCENARIOS_DIR` | `./scenarios` before the bundled packages | Optional scenario search and authoring root; relative paths resolve from the launch directory |
| `BEDROCK_MAX_RETRIES` | `2` | SDK retry budget for Bedrock throttling |
| `ELEVENLABS_API_KEY` | — | Server-side TTS proxy for `POST /api/tts`; absent → 503 `tts_unavailable` |
| `OPENAI_API_KEY` | — | Whisper speech-to-text for `POST /api/transcribe`; also auto-selects the `openai` chat provider if it's the only key set |
| `ALLOWED_ORIGINS` | `http://localhost:5173,http://localhost:4173,http://localhost:3000` | Comma-separated HTTP CORS and browser WebSocket Origin allow-list. A page served from your own machine is always allowed, on any port |
| `ALLOWED_HOSTS` | empty | Comma-separated hostnames the server answers to over HTTP and WebSocket, without a scheme or port. `localhost` and `127.0.0.1` always work |
| `TOWNSHIP_RUNS_DIR` / `TOWNSHIP_STATE_DIR` / `TOWNSHIP_CACHE_PATH` | Repository-local paths | Override completed-run, mutable-state, and latest replay-cache locations |

### Provider matrix

Auto-detection order when `LLM_PROVIDER` is unset: `ANTHROPIC_API_KEY` → anthropic,
`AWS_BEARER_TOKEN_BEDROCK` → bedrock, `OPENAI_API_KEY` → openai,
`OPENROUTER_API_KEY` → openrouter, then a `claude` CLI on the PATH → claude-cli (your
Claude subscription; `TOWNSHIP_NO_CLI_AUTODETECT=1` skips this step), else **mock**
(with a loud log warning).

| `LLM_PROVIDER` | Credentials | Model env (default) | Extra knobs |
|---|---|---|---|
| `bedrock` | `AWS_BEARER_TOKEN_BEDROCK` or AWS credential chain | `BEDROCK_MODEL_ID` (Claude Sonnet 4.5) | `AWS_REGION`, `BEDROCK_CACHE_SYSTEM`, `BEDROCK_MAX_RETRIES` |
| `anthropic` | `ANTHROPIC_API_KEY` | `ANTHROPIC_MODEL` (`claude-sonnet-4-5`) | `ANTHROPIC_CACHE_SYSTEM` |
| `claude-cli` | a signed-in `claude` CLI (your Claude subscription) | `CLAUDE_CLI_MODEL` (`claude-sonnet-5`) | `CLAUDE_CLI_BIN` if `claude` is not on the PATH; `CLAUDE_CLI_FALLBACK_MODEL`; at a usage limit it waits `CLAUDE_CLI_LIMIT_PAUSE_S` (`300`) and tries again, `CLAUDE_CLI_LIMIT_RETRIES` (`6`) times |
| `openai` | `OPENAI_API_KEY` | `OPENAI_MODEL` (`gpt-4.1-mini`) | `OPENAI_BASE_URL` for any OpenAI-compatible host |
| `openrouter` | `OPENROUTER_API_KEY` | `OPENROUTER_MODEL` (`anthropic/claude-sonnet-4.5`) | `OPENROUTER_BASE_URL` |
| `ollama` | none | `OLLAMA_MODEL` (`llama3.1`) | `OLLAMA_BASE_URL` (`http://localhost:11434/v1`) |
| `lmstudio` | none | `LMSTUDIO_MODEL` (`local-model`) | `LMSTUDIO_BASE_URL` (`http://localhost:1234/v1`) |
| `mock` | none | — | `MOCK_DELAY_S` per-call pacing (default `0.05`; `0` for headless speed) |

`claude-cli` needs the CLI and its sign-in on the same machine. It runs on your Claude
subscription alone: no API key is passed to it, even when one is set, and none of your
own settings, hooks or `CLAUDE.md` files are read. If the CLI is signed out the run
stops at once with `stopped_reason: "signed_out"`, and goes on from there once you have
signed in again. The Docker image has neither the CLI nor a sign-in, so use this one
from a source checkout or a wheel install.

OpenAI, OpenRouter, Ollama, and LM Studio share the optional Python `openai` client.
It is included by the source development install and Docker image. A plain wheel
install must request it explicitly:

```bash
pip install 'township[openai]'
```

**Ollama recipe** — fully local, fully free:

```bash
ollama pull llama3.1
LLM_PROVIDER=ollama OLLAMA_MODEL=llama3.1 make dev-backend
# Ollama on another machine? Point at it:
LLM_PROVIDER=ollama OLLAMA_BASE_URL=http://192.168.1.20:11434/v1 make dev-backend
```

## Docker — single container

The `Dockerfile` is a two-stage build: stage 1 compiles the React/Phaser frontend,
stage 2 installs the FastAPI backend and copies `frontend/dist` in next to it. At
runtime one process serves everything — the API under `/api`, the WebSocket at `/ws`,
and the built frontend at `/` (FastAPI mounts `frontend/dist` with an SPA fallback
whenever the directory exists).

```bash
docker build -t township .          # or: make docker
docker run -p 127.0.0.1:8000:8000 -e LLM_PROVIDER=mock township
```

Open http://localhost:8000 — the whole app, one container, zero keys. For a real
provider, pass the credentials through:

```bash
docker run -p 127.0.0.1:8000:8000 \
  -e AWS_BEARER_TOKEN_BEDROCK=... -e AWS_REGION=us-east-2 township
```

**What's baked in:** the backend application (with every provider but `claude-cli`),
the built frontend, and all packages under `scenarios/`; tests and local
state are deliberately excluded. Python dependencies are installed from the
hash-verified `backend/requirements.txt` export of `uv.lock`; uvicorn imports the
copied application source directly. The runtime uses an unprivileged user, exposes
a health check at `/api/health`, and writes runs beneath `/app/runs`.

## docker-compose — containerized dev

```bash
docker compose up                          # mock provider, zero keys
LLM_PROVIDER=bedrock docker compose up     # real LLM (export creds first)
```

What you get (`docker-compose.yml`):

- **backend** — the production image, but running `uvicorn --reload` on :8001 with
  `./backend` and `./scenarios` live-mounted, so code and scenario edits
  hot-reload inside the container. Durable state and completed runs use
  Docker-managed `backend_data` and `backend_runs` volumes so the unprivileged
  backend can write on native Linux. The data volume retains mutable state and
  the latest replay cache. `LLM_PROVIDER` defaults to `mock`; hosted
  provider credentials and local OpenAI-compatible endpoints pass through from
  your shell.
- **frontend** — a plain `node:22-slim` container running
  `npm ci && npm run dev --host`. It shares the backend's network namespace
  (`network_mode: "service:backend"`), which is why *both* :8001 and :5173 are published on the
  backend service and why Vite's proxy target `http://localhost:8001` resolves
  correctly. Its `node_modules` live in a named volume so Linux binaries never
  clobber a macOS host install.

Open http://localhost:5173 for the dev UI, :8001 for the raw API.

### Python wheel boundary

The Python wheel intentionally contains the API, CLI, and shipped scenario
packages, but not the compiled React/Phaser frontend. An installed
`township serve` therefore starts an API-only server and prints a clear notice.
Use the Docker image for the complete one-process application, or use a source
checkout and run/build the frontend alongside the backend. In a wheel install,
default mutable state and completed runs live under `./data/state` and `./runs`
in the launch directory; `TOWNSHIP_STATE_DIR` and `TOWNSHIP_RUNS_DIR` override
those locations. The base wheel supports mock, Bedrock, and direct Anthropic; install
`township[openai]` before selecting OpenAI, OpenRouter, Ollama, or LM Studio.

### Persistent-state operations

Provide writable, durable storage for `TOWNSHIP_STATE_DIR`, `TOWNSHIP_RUNS_DIR`, and
the parent of `TOWNSHIP_CACHE_PATH`. Run/cache finalization is best-effort so storage
trouble cannot change a completed deliberation into a failed one; monitor the server
logs and do not assume every completion produced an artifact. A successfully
published run directory appears atomically with `summary.json` and `events.json`;
`recap.md` is optional.

`data/state/player_capabilities.json` contains only SHA-256 digests of browser-held
capabilities. Relationships and journals are validated strictly and mutations are
atomically written before their endpoints acknowledge success. Corruption or a
required write/migration failure locks all private-state routes closed with 503 until
an operator repairs the state and restarts Township. During an upgrade from a
pre-capability deployment, unbound relationship/journal rows are removed from the
active files and retained locally as `*.legacy-unbound.json`; these quarantine files
are recovery material, never API-visible state. Back them up before migration, review
them offline, and do not reinsert rows without a trustworthy capability binding.

## Static demo (GitHub Pages)

A keyless, backend-free build of the frontend that replays the recorded demo
caches — no server, no API keys:

```bash
make demo-build     # npm run demo:build → frontend/dist-demo
make demo-preview   # serve it locally
```

`demo:build` first runs `frontend/scripts/stage-demo.mjs`, which stages every
recording under `scenarios/<id>/demo/`, whole and a day at a time, with its
[story](scenario-format.md#the-story-demostory-demonotesjson-optional) for each town
(plus a `GET /api/scenario`-shaped bootstrap payload per scenario and a
`manifest.json`) into `frontend/public/demo/`, then builds with `VITE_DEMO_MODE=1`.
In demo mode the WebSocket provider is swapped for the recorded event feed, and
whatever needs a backend (talking with a resident, the microphone, reading aloud,
putting a development to the town on the What if page) becomes a pointer at the local
install; `?scenario=<id>` and `?feed=<id>` switch between staged recordings at runtime.
`.github/workflows/pages.yml` deploys `frontend/dist-demo` to GitHub Pages on every
push to `main`.

Staging requires the current `schema_version` and `privacy_version` and a valid event
array. It fails the build on an unversioned cache rather than guessing whether prose
from a pre-private-boundary run is safe to publish; regenerate legacy demos with
`scripts/generate_demo_cache.py`, or `make demo-cache` for a campaign.

For a zero-key walkthrough with the live backend features intact, use `make demo`
instead. The strip along the foot of every page starts a day or a campaign there and
stops it again, and the Ledger plays the last one back.

## Reverse proxy

If you put nginx/Caddy/Traefik in front of Township, remember the WebSocket:
`/ws` needs the HTTP Upgrade headers forwarded or the live event stream silently
dies while REST keeps working. nginx example:

```nginx
location /ws {
    proxy_pass http://127.0.0.1:8000;
    proxy_set_header Host $host;
    proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection "upgrade";
    proxy_read_timeout 3600s;   # simulations stream for a while
}
location / {
    proxy_pass http://127.0.0.1:8000;
    proxy_set_header Host $host;
}
```

Also set both `ALLOWED_ORIGINS` and `ALLOWED_HOSTS` for the public URL (for example,
`ALLOWED_ORIGINS=https://township.example.org` and
`ALLOWED_HOSTS=township.example.org`). Left alone, both allow only your own computer.
Origin and Host checks prevent browser CSRF and DNS rebinding; they are not user
authentication. If the instance is reachable beyond your machine, put your
proxy's auth (basic auth, OAuth proxy, VPN) in front of it, or anyone who can reach
the API directly can start simulations and spend its provider budget.

## Cost guardrails

- **Concurrency cap.** Every provider wraps its calls in an
  `asyncio.Semaphore(max_concurrent)`. The factory reads `LLM_MAX_CONCURRENT`
  (`backend/providers/factory.py`; 10 when it is blank, 4 for `claude-cli`), so no
  matter how many towns run in parallel, at most that many LLM calls are in flight.
- **Spending cap.** `LLM_BUDGET_USD`, or `--budget` and `budget_usd` for one run,
  stops a paid run cleanly before the beat that would pass it, be it the first. What
  was played is kept, and a campaign can be resumed from that very hour, with a cap of
  its own. Compose does not pass the variable through:
  add it to `docker-compose.yml` before you use a paid provider there. Before a paid
  campaign `township run` also prints an estimate and asks.
- **Live usage accounting.** Every provider tracks tokens and dollars via a shared
  `UsageTracker` priced from the `MODEL_COSTS` catalog in
  `backend/providers/base.py`. The running report — total tokens, cache hits, cost,
  call count — is exposed on `GET /api/health` and `GET /api/simulation/status`, and
  persists into each run's `summary.json`. Watch it mid-run:

  ```bash
  curl -s localhost:8001/api/simulation/status | python3 -c \
    "import json,sys; print(json.load(sys.stdin)['usage'])"
  ```

- **Prompt caching is opt-in.** `BEDROCK_CACHE_SYSTEM=1` or
  `ANTHROPIC_CACHE_SYSTEM=1` marks the complete system block as ephemeral. Township
  includes changing memories, stance, and goals in that block, so the default
  is `0`: whole-block caching can create writes without later reads. Enable it only
  after a representative run shows useful `total_cache_read_tokens`; provider
  behavior and economics vary.
- **Replay is free.** Demos should replay cached runs (`POST /api/simulation/replay`,
  `township replay`) — zero LLM calls, identical event stream. Save the live calls
  for chatting with a resident and for the What if page, which are the genuinely
  interactive parts.
