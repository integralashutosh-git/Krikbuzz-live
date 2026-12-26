import type { Config } from '@netlify/functions';
import { getUser } from '@netlify/identity';
import { liveMatches } from '../lib/cricketdata.js';
import { ask, chatSince, leaderboard, postChat, predict } from '../lib/fans.js';
import { HttpError } from '../lib/http.js';
import { advanceMatch, ballsSince, getScore } from '../lib/match.js';

async function requireUser() {
  const user = await getUser();
  if (!user) throw new HttpError(401, 'Please log in again to continue.');
  return { id: user.id, name: (user.name?.trim() || 'Fan').slice(0, 80), roles: user.roles ?? [] };
}

async function readJson(req: Request): Promise<Record<string, unknown>> {
  if (!req.headers.get('content-type')?.includes('application/json')) throw new HttpError(415, 'Send JSON');
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new HttpError(400, 'Invalid JSON body');
  return body as Record<string, unknown>;
}

function position(url: URL, name: string) {
  const value = Number(url.searchParams.get(name) ?? 0);
  if (!Number.isSafeInteger(value)) throw new HttpError(400, `Invalid ${name}`);
  return Math.max(0, value);
}

async function demoMatch() {
  await advanceMatch();
  return { id: 'demo', status: 'LIVE', teamA: 'India', teamB: 'Australia', score: await getScore() };
}

async function route(req: Request): Promise<unknown> {
  const url = new URL(req.url);
  const path = url.pathname.replace(/\/+$/, '');
  switch (`${req.method} ${path}`) {
    case 'GET /api/health': return { status: 'ok' };
    case 'GET /api/matches': return [await demoMatch()];
    case 'GET /api/matches/live': return liveMatches();
    case 'GET /api/matches/demo': return demoMatch();
    case 'GET /api/matches/demo/score': await advanceMatch(); return getScore();
    case 'GET /api/matches/demo/balls': await advanceMatch(); return { balls: await ballsSince(position(url, 'since')) };
    // One polling request replaces the Java backend's WebSocket feed.
    case 'GET /api/matches/demo/updates': {
      await advanceMatch();
      const [score, balls, chat] = await Promise.all([
        getScore(), ballsSince(position(url, 'since'), 60), chatSince(position(url, 'chatSince'))]);
      return { score, balls, chat };
    }
    case 'GET /api/matches/demo/leaderboard': return leaderboard();
    case 'GET /api/matches/demo/chat': return chatSince();
    case 'POST /api/matches/demo/chat': { const user = await requireUser(); return postChat(await readJson(req), user); }
    case 'POST /api/matches/demo/predictions': {
      const user = await requireUser();
      const input = await readJson(req);
      await advanceMatch();
      return predict(input, user);
    }
    case 'POST /api/matches/demo/ask': return ask(await readJson(req));
    case 'POST /api/matches/demo/simulate': {
      if (!(await requireUser()).roles.includes('admin')) throw new HttpError(403, 'Admin only');
      await advanceMatch(true);
      return (await ballsSince(0, 1))[0];
    }
    default: throw new HttpError(404, 'Not found');
  }
}

export default async (req: Request) => {
  const headers = { 'Cache-Control': 'no-store' };
  try {
    return Response.json(await route(req), { headers });
  } catch (error) {
    if (error instanceof HttpError) return Response.json({ error: error.message }, { status: error.status, headers });
    console.error(error);
    return Response.json({ error: 'Something went wrong. Please try again.' }, { status: 500, headers });
  }
};

export const config: Config = { path: '/api/*' };
