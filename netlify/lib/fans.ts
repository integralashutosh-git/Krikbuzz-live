import { and, desc, eq, gt, sql } from 'drizzle-orm';
import { db } from '../../db/index.js';
import { balls, chatMessages, predictions } from '../../db/schema.js';
import { HttpError } from './http.js';
import { ballsSince, getScore } from './match.js';

export type Fan = { id: string; name: string };

export async function predict(input: Record<string, unknown>, fan: Fan) {
  const { innings, over, bucket } = input;
  if (typeof bucket !== 'string' || !['0-5', '6-10', '11+'].includes(bucket)) throw new HttpError(400, 'Invalid bucket');
  const score = await getScore();
  const openOver = score.ball === 0 ? score.over : score.over + 1;
  if (innings !== score.innings || over !== openOver) throw new HttpError(409, 'Prediction is locked for that over');
  if (openOver >= 20) throw new HttpError(409, 'This innings has no more overs to predict');
  const [row] = await db.insert(predictions)
    .values({ innings: score.innings, over: openOver, bucket, userId: fan.id, userName: fan.name })
    .onConflictDoNothing().returning({ id: predictions.id });
  if (!row) throw new HttpError(409, 'Already predicted this over');
  return { accepted: true, id: row.id, innings: score.innings, over: openOver, bucket };
}

/** Exact bucket scores 10, a neighbouring bucket 3, once six legal balls of the over are recorded. */
async function scoreCompletedOvers() {
  await db.execute(sql`
    with completed as (
      select ${balls.innings} as innings, ${balls.over} as over_number,
        case when sum(${balls.runs} + ${balls.extras}) <= 5 then 0
             when sum(${balls.runs} + ${balls.extras}) <= 10 then 1 else 2 end as actual
      from ${balls}
      where ${balls.innings} in (select innings from predictions where points is null)
      group by 1, 2
      having count(*) filter (where ${balls.legal}) >= 6
    )
    update predictions p
    set points = case abs(c.actual - case p.bucket when '0-5' then 0 when '6-10' then 1 else 2 end)
      when 0 then 10 when 1 then 3 else 0 end
    from completed c
    where p.points is null and p.innings = c.innings and p.over_number = c.over_number`);
}

export async function leaderboard() {
  await scoreCompletedOvers();
  const points = sql<number>`coalesce(sum(${predictions.points}), 0)::int`;
  return db.select({
    name: sql<string>`max(${predictions.userName})`,
    points,
    correct: sql<number>`(count(*) filter (where ${predictions.points} = 10))::int`,
    predictions: sql<number>`count(*)::int`,
  }).from(predictions).groupBy(predictions.userId).orderBy(desc(points)).limit(50);
}

const chatEvent = (m: typeof chatMessages.$inferSelect) =>
  ({ type: 'chat', id: m.id, matchId: 'demo', name: m.name, text: m.text, time: m.createdAt.toISOString() });

export async function postChat(input: Record<string, unknown>, fan: Fan) {
  const text = typeof input.text === 'string' ? input.text.trim() : '';
  if (!text) throw new HttpError(400, 'Message cannot be empty');
  if (text.length > 500) throw new HttpError(400, 'Message is too long');
  const [{ recent }] = await db.select({ recent: sql<number>`count(*)::int` }).from(chatMessages)
    .where(and(eq(chatMessages.userId, fan.id), gt(chatMessages.createdAt, new Date(Date.now() - 10_000))));
  if (recent >= 5) throw new HttpError(429, 'Maximum 5 messages per 10 seconds');
  if (/\b(idiot|kill yourself|hate you|slur)\b/i.test(text)) throw new HttpError(422, 'Message blocked by moderation');
  const [row] = await db.insert(chatMessages).values({ userId: fan.id, name: fan.name, text }).returning();
  return chatEvent(row);
}

export async function chatSince(since = 0) {
  const rows = await db.select().from(chatMessages).where(gt(chatMessages.id, since))
    .orderBy(desc(chatMessages.id)).limit(50);
  return rows.reverse().map(chatEvent);
}

export async function ask(input: Record<string, unknown>) {
  const question = typeof input.question === 'string' ? input.question.trim() : '';
  if (!question || question.length > 300) throw new HttpError(400, 'Ask a question of up to 300 characters');
  return { answer: await answer(question.toLowerCase().replace(/[^a-z0-9. ]/g, ' ').replace(/\s+/g, ' ').trim()) };
}

async function answer(q: string): Promise<string> {
  const has = (...phrases: string[]) => phrases.some(phrase => q.includes(phrase));
  const score = await getScore();
  const none = 'No delivery has been recorded yet.';
  if (has('top scorer', 'most runs', 'highest scorer', 'leading batter')) {
    const runs = sql<number>`sum(${balls.runs})::int`;
    const [top] = await db.select({ batter: balls.batter, runs }).from(balls)
      .where(eq(balls.innings, score.innings)).groupBy(balls.batter).orderBy(desc(runs)).limit(1);
    return top ? `${top.batter} is the top scorer with ${top.runs} runs in this innings.` : none;
  }
  if (has('last ball', 'latest ball', 'last delivery', 'latest delivery') || q === 'what happened') {
    return (await ballsSince(0, 1))[0]?.commentary ?? none;
  }
  if (has('last over', 'latest over', 'previous over')) {
    const [last] = await ballsSince(0, 1);
    if (!last) return none;
    const [over] = await db.select({
      runs: sql<number>`sum(${balls.runs} + ${balls.extras})::int`,
      wickets: sql<number>`(count(*) filter (where ${balls.wicket}))::int`,
    }).from(balls).where(and(eq(balls.innings, last.innings), eq(balls.over, last.over)));
    return `Innings ${last.innings}, over ${last.over + 1} has ${over.runs} runs and ${over.wickets} wickets so far.`;
  }
  if (has('rate') || q === 'crr') return `The current run rate is ${score.runRate}.`;
  if (has('wicket', 'outs', 'dismissed')) return `The batting side has lost ${score.wickets} wickets.`;
  if (has('overs', 'over completed', 'over bowled')) return `The innings is ${score.overs} overs complete.`;
  if (has('bowler', 'bowling', 'batter', 'batsman', 'who is batting')) {
    const [last] = await ballsSince(0, 1);
    const role = has('bowler', 'bowling') ? 'bowler' : 'batter';
    return last ? `The most recently recorded ${role} is ${last[role]}.` : none;
  }
  if (has('score', 'how many runs', 'runs scored', 'total runs')) {
    return `The score is ${score.runs}/${score.wickets} after ${score.overs} overs.`;
  }
  return 'I can answer from stored match data: current score, wickets, overs, run rate, top scorer, latest recorded batter or bowler, last over, and last ball.';
}
