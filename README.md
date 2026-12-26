# Krikbuzz Live

A mobile-first live cricket match centre with a continuously running demo match, reliable replay, predictions, fan chat and grounded match answers.

## Feature status for judges

| Area | Status | Evidence or limit |
| --- | --- | --- |
| Auth and roles | Implemented | Signup, login, BCrypt, bearer JWT, server-checked admin route |
| Live feed and score | Implemented | Persisted sequenced balls, legal-over score, HTTP replay |
| Realtime | Implemented locally | Two Redis-connected hubs; 50 local clients received a ball within 104 ms; temporary tunnel exceeded 1 second |
| Predictions | Implemented with a race at the lock boundary | Unique per fan/over and automatic 10/3/0 scoring; see `ARCHITECTURE.md` |
| Fan chat | Implemented with fallback moderation | Realtime fan-out, 5 per 10 seconds, HTTP 422 for blocked text; full AI moderation needs a key |
| AI | Adapter tested, live provider unverified | Gemini commentary, intent classification, and moderation are optional until a replacement key is configured |
| Product | Implemented | Mobile UI, reconnecting feed, loading/error states, keyboard labels, installable PWA |

The currently running Cloudflare Quick Tunnel is a preview, not a qualifying final link: it depends on the developer's computer. The submission form requires the solution to work independently through 31 January.

## Run the full stack

1. Copy `.env.example` to `.env` and replace the passwords and JWT secret.
2. Run `docker compose up --build`.
3. Open `http://localhost:8080`.

An admin is created from `ADMIN_EMAIL` and `ADMIN_PASSWORD`. A demo delivery is generated every 2.5 seconds without manual input. Set `GEMINI_API_KEY` in `.env` to enable Gemini commentary, moderation and Q&A intent classification. The default Gemini model is `gemini-3.5-flash-lite`; `GEMINI_MODEL` can override it. The existing OpenRouter-compatible path remains available through `AI_API_KEY`, `AI_BASE_URL` and `AI_MODEL`. Gemini takes priority when both keys are present. Without a key, deterministic commentary, a local moderation fallback and the main grounded Q&A intents still work.

**Test login:** Use the sign-up dialog to create a fan with an email and password of your choice, then log in with those credentials. The admin account uses `ADMIN_EMAIL` and `ADMIN_PASSWORD` from the private `.env`; admin credentials are not published. `node scripts/auth-smoke.mjs` verifies the configured admin login locally without printing its password.

**AI usage log:** A coding assistant helped implement and review the Java services, client, tests, deployment configuration, and these documents. Runtime Gemini integration was implemented and tested against a local HTTP stub. A real Gemini key has not been configured or verified, so current live commentary is deterministic and chat moderation uses the local fallback. Match answers are built from stored deliveries rather than model-generated statistics. No user key or runtime model response is committed to the repository.

## Public demo deployment

For a temporary no-cost public link from your own computer, keep Docker Desktop and the Compose stack running, then run `cloudflared tunnel --url http://localhost:8080`. Cloudflare prints an HTTPS `trycloudflare.com` URL that serves the complete app, including `/api` and `/ws`. Verify that URL with the smoke scripts. Keep the computer awake and the tunnel process open during judging; the URL changes when a new Quick Tunnel starts and has no uptime guarantee. This route does not need Netlify or a domain.

The backend needs an always-on Docker host for PostgreSQL, Redis, the simulator and WebSockets. A VPS with at least 4 GB RAM and 2 vCPUs is a practical starting point for the demo; 8 GB gives more room for builds and concurrent traffic. Run the existing Compose stack on the VPS and put an HTTPS reverse proxy in front of port 8080. Keep PostgreSQL and Redis private to Docker; neither service publishes a host port. Set `APP_PORT=127.0.0.1:8080` in the VPS `.env` so only the reverse proxy can reach the gateway. Set strong `POSTGRES_PASSWORD`, `JWT_SECRET`, and `ADMIN_PASSWORD` values. Set `WEB_ORIGIN` to the exact Netlify site origin, for example `https://your-site.netlify.app` (no trailing slash). Set `GEMINI_API_KEY` only in the VPS `.env`, which is gitignored. Then run `docker compose up --build -d` and verify `https://your-api-domain/api/health` returns `{"status":"ok"}`.

Netlify publishes only the `web` directory, as defined in `netlify.toml`. In Netlify's build environment, set `API_BASE_URL` to the public HTTPS origin of the VPS gateway, for example `https://your-api-domain`. The build writes that origin into `web/config.js`; the client uses it for HTTP requests and WebSocket connections. The build deliberately fails when `API_BASE_URL` is missing or malformed, to avoid publishing a disconnected client. For local Compose use, the checked-in `web/config.js` has an empty origin, so the browser uses its own host.

After both deployments, run `KRIKBUZZ_URL=https://your-api-domain node scripts/smoke.mjs` and `KRIKBUZZ_URL=https://your-api-domain node scripts/replay-smoke.mjs`, then open the Netlify site on a phone and verify sign-up, predictions, chat and grounded answers. Keep the backend URL available to the judges for direct API and WebSocket contract tests.

## Services

| Service | Responsibility | Storage |
| --- | --- | --- |
| Gateway | Static mobile UI, HTTP and WebSocket routing | None |
| Auth | Signup, login, BCrypt password hashes, signed bearer JWTs, server roles | `krikbuzz_auth` |
| Match and match-hub | Persisted deliveries, scorecard, simulator, replay, WebSocket fan-out | `krikbuzz_match` |
| Fan | Predictions, scoring, leaderboard, chat, moderation and Q&A | `krikbuzz_fan` |

The match is served by two independent instances. The primary runs the simulator; both subscribe to Redis pub/sub and deliver events to their own WebSocket clients. PostgreSQL is the source of truth, so a connecting client requests all `seq` values greater than its last seen value before joining the live stream. The frontend reconnects with that `seq` and discards duplicates. Redis pub/sub is transient; replay always comes from PostgreSQL.

The UI is installable as a PWA and caches its shell plus the last successful score and ball feed for an offline view.

Each Spring process launches from the same artifact with a distinct `SPRING_PROFILES_ACTIVE` value. Controllers only exist in their assigned service profile. Each service has its own database; the match instances share the match database. The shared artifact keeps the hackathon setup small while preserving separate processes, scaling and service data ownership.

The Java backend uses the requested layered package layout:

```text
src/main/java/com/krikbuzzlive/Krikbuzz_live/
├── KrikbuzzLiveApplication.java
├── controller/   HTTP endpoints and web configuration
├── service/      auth, match, fan, AI and WebSocket logic
└── repository/   JPA entities and persistence interfaces
```

## API contract

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/api/health` | `{"status":"ok"}` |
| POST | `/api/auth/signup` | `{email,password,name}`; returns `{token,user}` |
| POST | `/api/auth/login` | `{email,password}`; returns `{token,user}` |
| GET | `/api/matches` | Lists the live `demo` match |
| GET | `/api/matches/demo/score` | Current runs, wickets, legal overs, run rate and next-over state |
| GET | `/api/matches/demo/balls?since=0` | Every recorded delivery with `seq > since` |
| WS | `/ws?matchId=demo&since=0` | Replay, then JSON `ball`, `commentary` and `chat` events |
| POST | `/api/matches/demo/predictions` | Bearer token; `{innings,over,bucket}` |
| GET | `/api/matches/demo/leaderboard` | Scored fan ranking |
| GET/POST | `/api/matches/demo/chat` | POST requires bearer token and `{text}` |
| POST | `/api/matches/demo/ask` | `{question}`; returns `{answer}` |
| POST | `/api/matches/demo/simulate` | Admin bearer token only |

`over` in prediction requests is zero-based. The UI shows human-readable over numbers. A prediction is accepted for the open next over only, once per fan. It closes as soon as that over begins. Completed overs score 10 for the exact bucket, 3 for an adjacent bucket and 0 otherwise. Wides add runs but do not advance the legal ball count.

## Local verification

Use Java 21+ and run `./mvnw test` or `mvnw.cmd test` on Windows. The tests start real HTTP servers with H2 databases and verify the auth contract, admin-only simulation, persisted ball replay and sequence filtering. `node --check web/app.js` checks the frontend script.

With the Compose stack running, `node scripts/smoke.mjs` checks gateway health and waits for a live WebSocket ball. Set `KRIKBUZZ_CLIENTS=50` to check simultaneous fan-out and require delivery within one second. A local run delivered to all 50 clients with a maximum observed latency of 114 ms.

Run `node scripts/auth-smoke.mjs` locally to confirm the configured admin password works and anonymous users cannot simulate a ball. This script reads the gitignored `.env` and does not print credentials.

Run `node scripts/replay-smoke.mjs` to verify that a reconnecting WebSocket receives missed persisted balls in sequence order.

## Walkthrough notes

**Missed balls:** Each delivery commits with an increasing database sequence. On reconnect, the client supplies its last sequence. The WebSocket handler sends all later persisted deliveries in order while holding the connection broadcast lock, then registers that client for live events. It filters events at or below the last sent sequence.

**Grounded answers:** Score, run rate, top scorer and latest ball are calculated from stored deliveries. Unsupported questions return a refusal. An optional LLM classifies free-form questions into those known intents and writes one-line commentary from a single ball's facts. It cannot change score data.

**At 100,000 fans:** The first pressure point is WebSocket connection count and per-instance network output. Add match-hub replicas behind the gateway; Redis distributes new events, while PostgreSQL remains the replay source. For deeper replay history, page the ball endpoint and use read replicas or a cached recent-sequence window. Keep only one simulator writer per match.
