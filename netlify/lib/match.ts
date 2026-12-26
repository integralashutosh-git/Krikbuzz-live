import { desc, eq, gt, sql } from 'drizzle-orm';
import { db } from '../../db/index.js';
import { balls } from '../../db/schema.js';

type Ball = typeof balls.$inferSelect;
type Queryable = Pick<typeof db, 'select'>;

const BALL_INTERVAL_MS = 5_000;
/** After a quiet spell the demo resumes with one ball instead of inventing everything that was missed. */
const RESUME_AFTER_MS = 60_000;
const MATCH_LOCK = 7_260_001;
export const REPLAY_LIMIT = 500;

async function latestBall(from: Queryable): Promise<Ball | undefined> {
  const [row] = await from.select().from(balls).orderBy(desc(balls.seq)).limit(1);
  return row;
}

async function inningsTotals(from: Queryable, innings: number) {
  const [row] = await from.select({
    runs: sql<number>`coalesce(sum(${balls.runs} + ${balls.extras}), 0)::int`,
    wickets: sql<number>`(count(*) filter (where ${balls.wicket}))::int`,
    legal: sql<number>`(count(*) filter (where ${balls.legal}))::int`,
  }).from(balls).where(eq(balls.innings, innings));
  return row;
}

function nextBall(innings: number, legalCount: number, time: Date): typeof balls.$inferInsert {
  const choice = Math.floor(Math.random() * 100);
  const legal = choice >= 7;
  const wicket = choice >= 93;
  const runs = wicket || !legal || choice < 35 ? 0 : choice < 62 ? 1 : choice < 75 ? 2 : choice < 90 ? 4 : 6;
  const batter = innings % 2 === 1 ? 'Rohit Sharma' : 'Travis Head';
  const commentary = wicket ? `Wicket! ${batter} is dismissed.`
    : !legal ? 'Wide ball. One extra run added.'
    : runs === 0 ? 'Dot ball. No run scored.'
    : runs === 4 ? `Four! ${batter} finds the boundary.`
    : runs === 6 ? `Six! ${batter} clears the rope.`
    : `${runs} run${runs === 1 ? '' : 's'} for ${batter}.`;
  return {
    innings, over: Math.floor(legalCount / 6), ball: (legalCount % 6) + 1, runs, extras: legal ? 0 : 1,
    legal, wicket, batter, bowler: innings % 2 === 1 ? 'Pat Cummins' : 'Jasprit Bumrah', commentary, time,
  };
}

function dueTimes(latest: Ball | undefined, now: number): Date[] {
  if (!latest) return [new Date(now)];
  const gap = now - latest.time.getTime();
  if (gap > RESUME_AFTER_MS) return [new Date(now)];
  const count = Math.max(0, Math.floor(gap / BALL_INTERVAL_MS));
  return Array.from({ length: count }, (_, i) => new Date(latest.time.getTime() + (i + 1) * BALL_INTERVAL_MS));
}

/**
 * Functions have no long-running process to host the simulator, so the demo match moves forward when it
 * is read: any delivery that is due by the clock is recorded first. The lock keeps readers from doubling up.
 */
export async function advanceMatch(force = false): Promise<void> {
  if (!force && dueTimes(await latestBall(db), Date.now()).length === 0) return;
  await db.transaction(async tx => {
    await tx.execute(sql`select pg_advisory_xact_lock(${MATCH_LOCK})`);
    const latest = await latestBall(tx);
    const now = Date.now();
    let times = dueTimes(latest, now);
    if (force && times.length === 0) times = [new Date(now)];
    if (times.length === 0) return;
    let innings = latest?.innings ?? 1;
    let { legal, wickets } = await inningsTotals(tx, innings);
    const rows = times.map(time => {
      if (legal >= 120 || wickets >= 10) { innings++; legal = 0; wickets = 0; }
      const ball = nextBall(innings, legal, time);
      if (ball.legal) legal++;
      if (ball.wicket) wickets++;
      return ball;
    });
    await tx.insert(balls).values(rows);
  });
}

export async function getScore() {
  const latest = await latestBall(db);
  const innings = latest?.innings ?? 1;
  const { runs, wickets, legal } = await inningsTotals(db, innings);
  const seq = latest?.seq ?? 0;
  return {
    runs, wickets, overs: `${Math.floor(legal / 6)}.${legal % 6}`,
    runRate: legal === 0 ? 0 : Math.round((runs * 600) / legal) / 100,
    balls: seq, seq, innings, over: Math.floor(legal / 6), ball: legal % 6,
  };
}

export const ballEvent = (b: Ball) => ({ type: 'ball', matchId: 'demo', ...b, time: b.time.toISOString() });

/** The newest deliveries after `since`, oldest first. */
export async function ballsSince(since: number, limit = REPLAY_LIMIT) {
  const rows = await db.select().from(balls).where(gt(balls.seq, since)).orderBy(desc(balls.seq)).limit(limit);
  return rows.reverse().map(ballEvent);
}
