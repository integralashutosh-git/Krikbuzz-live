import { and, eq, lte } from 'drizzle-orm';
import { db } from '../../db/index.js';
import { providerCache } from '../../db/schema.js';
import { HttpError } from './http.js';

const ID = 'cricketdata';
const RETRY_MS = 5 * 60_000;

const text = (value: unknown) => (value === null || value === undefined ? '' : String(value));
const list = (value: unknown): any[] => (Array.isArray(value) ? value : []);

const normalize = (row: any) => ({
  id: text(row.id), name: text(row.name), matchType: text(row.matchType), status: text(row.status),
  venue: text(row.venue), date: text(row.date), teams: list(row.teams).map(text),
  scores: list(row.score).map(s => ({ inning: text(s.inning), runs: Number(s.r) || 0, wickets: Number(s.w) || 0, overs: text(s.o) })),
});

async function fetchMatches(key: string) {
  const query = new URLSearchParams({ apikey: key, offset: '0' });
  const response = await fetch(`https://api.cricapi.com/v1/currentMatches?${query}`, { signal: AbortSignal.timeout(15_000) });
  const body: any = await response.json();
  if (text(body?.status).toLowerCase() !== 'success') throw new Error(`HTTP ${response.status}: ${text(body?.reason) || 'unsuccessful response'}`);
  return list(body.data).map(normalize);
}

/** Current real-world matches. The free plan allows 100 requests a day, so all visitors share one stored copy. */
export async function liveMatches() {
  const key = Netlify.env.get('CRICKETDATA_API_KEY')?.trim();
  if (!key) return { configured: false, matches: [], message: 'Add CRICKETDATA_API_KEY to enable CricketData live scores.' };
  const ttl = Math.max(60_000, Number(Netlify.env.get('CRICKETDATA_CACHE_MS')) || 900_000);
  const now = new Date();

  // Whoever moves next_attempt_at forward makes the upstream call; everyone else reads the stored copy.
  const claim = { nextAttemptAt: new Date(now.getTime() + RETRY_MS) };
  const claimed = await db.insert(providerCache).values({ id: ID, ...claim })
    .onConflictDoUpdate({ target: providerCache.id, set: claim, setWhere: and(eq(providerCache.id, ID), lte(providerCache.nextAttemptAt, now)) })
    .returning({ id: providerCache.id });
  if (claimed.length) {
    try {
      const matches = await fetchMatches(key);
      await db.update(providerCache)
        .set({ matches, fetchedAt: now, nextAttemptAt: new Date(now.getTime() + ttl) }).where(eq(providerCache.id, ID));
    } catch (error) {
      console.error('CricketData request failed:', error instanceof Error ? error.message.replaceAll(key, '[key]') : 'unknown error');
    }
  }
  const [row] = await db.select().from(providerCache).where(eq(providerCache.id, ID));
  if (!row?.matches || !row.fetchedAt) throw new HttpError(503, 'CricketData scores are not available right now. Trying again in a few minutes.');
  return { configured: true, matches: row.matches, updatedAt: row.fetchedAt.toISOString(), stale: now.getTime() - row.fetchedAt.getTime() > ttl };
}
