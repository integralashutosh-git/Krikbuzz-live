# Krikbuzz Live

A mobile first cricket match centre with live score, persisted ball by ball feed, replay, predictions, fan chat, leaderboard, and match answers grounded in stored data.

## Push and deploy with GitHub and Vercel

1. Create an empty **public** GitHub repository after the brief unlock date and push this project.
2. In Vercel, choose **Add New → Project**, import the GitHub repository, and keep the repository root as the project root.
3. Connect PostgreSQL and Redis integrations from Vercel Marketplace. This Vercel layout runs the three existing Spring profiles in one API process and uses one PostgreSQL database with the existing entity tables. Use a Redis provider such as Redis Cloud or Upstash.
4. Add the variables below in Vercel Project Settings for Production, then deploy the `main` branch.
5. Run the health and WebSocket checks against the Vercel deployment URL.

The project uses Vercel Services to route the web client and Java API on one origin. The API runs auth, match, and fan Spring profiles together. Its container listens on port 80, Vercel's default container port. Do not override `PORT` in Vercel Project Settings unless you also change the container listener. `Dockerfile.simulator` runs the match profile separately as a Vercel daemon, with its simulator enabled. The API uses the same match profile with the simulator disabled. Both need the same match database and Redis URL. This preserves one simulator writer and live WebSocket/API access.

Vercel Hobby allows 420 GB-hours/month for daemons: one 1 GiB simulator uses that allowance in about 17.5 days. Hobby therefore cannot meet the submission requirement that the match remain live through 31 January. The deployment can run on Hobby until its quota is exhausted; continuous simulator uptime requires a paid Vercel plan. Do not mark the always-live requirement complete on Hobby.

### Vercel project environment variables

| Variable | Value |
| --- | --- |
| `JWT_SECRET` | Random secret of at least 32 characters; same value for auth, match, and fan services |
| `ADMIN_EMAIL` | Private admin account email |
| `ADMIN_PASSWORD` | Private admin password; startup creates or rotates the admin |
| `DATABASE_URL` | JDBC URL or provider URL, for example `jdbc:postgresql://host:5432/database?sslmode=require` or `postgresql://user:password@host/database?sslmode=require` |
| `DATABASE_USER` | PostgreSQL user (optional when embedded in `DATABASE_URL`) |
| `DATABASE_PASSWORD` | PostgreSQL password (optional when embedded in `DATABASE_URL`) |
| `REDIS_URL` | Redis connection URL from the Marketplace provider |
| `MATCH_URL` | `http://localhost:8080` for the combined Vercel API service |
| `GEMINI_API_KEY` | Optional Gemini key; use a newly issued key stored only in Vercel |
| `GEMINI_MODEL` | `gemini-3.5-flash-lite` |
| `CRICKETDATA_API_KEY` | CricketData account key; set on the API service only |
| `CRICKETDATA_CACHE_MS` | Optional provider cache TTL; default `900000` (15 minutes) |

Set `DATABASE_URL`, `DATABASE_USER`, `DATABASE_PASSWORD`, `JWT_SECRET`, `ADMIN_EMAIL`, and `ADMIN_PASSWORD` for both the `api` service and the `match-simulator` daemon. Set `REDIS_URL` for both. Set `MATCH_URL=http://localhost:8080` on the API service. Set `SIMULATOR_ENABLED=false` for `api` and `SIMULATOR_ENABLED=true` for the daemon; the Dockerfiles include these defaults. Add `GEMINI_API_KEY` and `GEMINI_MODEL` to both services when you have a replacement key. Never commit `.env`, provider keys, or Vercel credentials.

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
