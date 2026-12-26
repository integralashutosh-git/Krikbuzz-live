# Krikbuzz Live

A mobile first cricket match centre with live score, persisted ball by ball feed, replay, predictions, fan chat, leaderboard, and match answers grounded in stored data.

## Push and deploy with GitHub and Vercel

1. Create an empty **public** GitHub repository after the brief unlock date and push this project.
2. In Vercel, choose **Add New → Project**, import the GitHub repository, and keep the repository root as the project root.
3. This repository's Vercel API uses the `hackathon` Spring profile. It needs no external PostgreSQL or Redis account; H2 stores demo data in memory and WebSocket fan-out stays in the API process.
4. Deploy the `main` branch. `JWT_SECRET` is optional in the hackathon profile; if omitted, the API generates an in-memory secret at startup. `ADMIN_EMAIL` and `ADMIN_PASSWORD` are optional and only needed to seed an admin login.
5. Run the health and WebSocket checks against the Vercel deployment URL.

The project uses Vercel Services to route the web client and Java API on one origin. The API runs auth, match, fan, and hackathon Spring profiles together. Its container listens on port 80, Vercel's default container port. The simulator runs in that API process while the instance is active. The Vercel hackathon profile uses in-memory H2 and local WebSocket fan-out, so it needs no database or Redis environment variables.

This is a hackathon demo configuration. H2 data resets when a Vercel instance restarts, and Vercel may start more than one instance; persistent data and cross-instance WebSocket fan-out are not guaranteed. Use the normal PostgreSQL/Redis configuration for a persistent deployment. Vercel Hobby also cannot guarantee an always-running simulator.

### Vercel project environment variables

| Variable | Value |
| --- | --- |
| `JWT_SECRET` | Optional for the hackathon profile; when set, use at least 32 characters |
| `ADMIN_EMAIL` | Optional private admin account email |
| `ADMIN_PASSWORD` | Optional private admin password; startup creates or rotates the admin |
| `GEMINI_API_KEY` | Optional Gemini key; use a newly issued key stored only in Vercel |
| `GEMINI_MODEL` | `gemini-3.5-flash-lite` |
| `CRICKETDATA_API_KEY` | CricketData account key; set on the API service only |
| `CRICKETDATA_CACHE_MS` | Optional provider cache TTL; default `900000` (15 minutes) |

Set `JWT_SECRET` for the API service. Add `ADMIN_EMAIL` and `ADMIN_PASSWORD` only if you want a seeded admin account. Gemini and CricketData keys are optional provider features. Never commit `.env`, provider keys, or Vercel credentials.

## CricketData live score integration

Create your own CricketData account and set `CRICKETDATA_API_KEY` in local `.env` or Vercel's API service environment. The key is sent only by the backend to `https://api.cricapi.com/v1/currentMatches`; it is never returned to the web client. `GET /api/matches/live` returns current match score snapshots for the CricketData matches panel. `CRICKETDATA_CACHE_MS` defaults to 900000 (15 minutes), matching the provider's published 100 requests/day free quota when used by one API instance. Multiple API instances or higher traffic can use more quota, so select a provider plan that fits the deployment. CricketData says registered-key data may be about 30 seconds behind. Its current-match endpoint returns score snapshots, not this app's ordered ball-by-ball event stream; the demo simulator continues to power the required ball feed, predictions, and replay.

## Local development with Docker Compose

1. Copy `.env.example` to `.env`; set the passwords and JWT secret.
2. Run `docker compose up --build`.
3. Open `http://localhost:8080`.

Compose starts auth, match, match hub, fan, PostgreSQL, Redis, and Nginx. The Vercel service layout is configured separately in `vercel.json`.

## API contract

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/api/health` | Returns `{"status":"ok"}` |
| POST | `/api/auth/signup` | `{email,password,name}` |
| POST | `/api/auth/login` | `{email,password}`; returns bearer token and user |
| GET | `/api/matches` | Lists the `demo` match |
| GET | `/api/matches/live` | CricketData current match score snapshots; API key stays server-side |
| GET | `/api/matches/demo/score` | Current score, legal overs, and run rate |
| GET | `/api/matches/demo/balls?since=<seq>` | Persisted deliveries after the sequence |
| WS | `/ws?matchId=demo&since=<seq>` | Ordered catch-up then live ball events |
| POST | `/api/matches/demo/predictions` | Authenticated `{innings,over,bucket}` |
| GET | `/api/matches/demo/leaderboard` | Scored prediction ranking |
| GET/POST | `/api/matches/demo/chat` | Authenticated post `{text}`; 5 messages per 10 seconds |
| POST | `/api/matches/demo/ask` | `{question}`; answers use stored match data |
| POST | `/api/matches/demo/simulate` | Admin only |

## Demo logins and checks

Create a fan account in the UI. The private admin account uses Vercel's `ADMIN_EMAIL` and `ADMIN_PASSWORD` variables. Do not publish admin credentials.

With the local Compose stack running:

- `node scripts/auth-smoke.mjs` checks admin login and verifies anonymous simulation is denied.
- `node scripts/smoke.mjs` checks health and WebSocket delivery. `KRIKBUZZ_CLIENTS=50` checks 50 clients.
- `node scripts/replay-smoke.mjs` checks ordered reconnect replay.
- `mvnw.cmd -q test` runs the Java contract and Gemini adapter tests.

## Feature and AI status

Auth/roles, persisted sequence feed, score, reconnect replay, predictions, leaderboard, chat limits, PWA, and grounded Q&A are implemented. Local 50-client fan-out passed within one second. AI commentary, question intent classification, and moderation use Gemini when a key is configured. The Gemini adapter is covered by a local HTTP stub test; live Gemini access has not been verified with a valid private key. Without a key, deterministic commentary, local keyword moderation, and supported grounded Q&A remain active.

Bonus UX: installable PWA shell, offline cached demo score and ball replay, browser wicket alerts while the app is open and connected, and microphone input for Ask the Match where browser speech recognition is supported. Wicket alerts use browser notifications; background delivery after closing the app needs a Web Push subscription service and VAPID configuration.

AI usage: an AI coding assistant helped create and review this repository. Runtime model output is not stored in source control. Q&A responses use stored ball data rather than generated match statistics.

## Architecture

See [ARCHITECTURE.md](ARCHITECTURE.md) for the service diagram, data model, replay design, and trade-offs. Java source uses `controller`, `service`, and `repository` packages.
