import { sql } from 'drizzle-orm';
import { bigserial, boolean, index, integer, jsonb, pgTable, text, timestamp, uniqueIndex } from 'drizzle-orm/pg-core';

export const balls = pgTable('balls', {
  seq: bigserial({ mode: 'number' }).primaryKey(),
  innings: integer().notNull(),
  over: integer('over_number').notNull(),
  ball: integer('ball_number').notNull(),
  runs: integer().notNull(),
  extras: integer().notNull(),
  legal: boolean().notNull(),
  wicket: boolean().notNull(),
  batter: text().notNull(),
  bowler: text().notNull(),
  commentary: text().notNull(),
  time: timestamp('recorded_at', { withTimezone: true, mode: 'date' }).notNull(),
}, table => [index('idx_balls_innings_over').on(table.innings, table.over)]);

export const predictions = pgTable('predictions', {
  id: bigserial({ mode: 'number' }).primaryKey(),
  innings: integer().notNull(),
  over: integer('over_number').notNull(),
  userId: text('user_id').notNull(),
  userName: text('user_name').notNull(),
  bucket: text().notNull(),
  points: integer(),
  createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
}, table => [
  uniqueIndex('uq_predictions_user_over').on(table.innings, table.over, table.userId),
  index('idx_predictions_open').on(table.innings).where(sql`points IS NULL`),
]);

export const chatMessages = pgTable('chat_messages', {
  id: bigserial({ mode: 'number' }).primaryKey(),
  userId: text('user_id').notNull(),
  name: text().notNull(),
  text: text().notNull(),
  createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
}, table => [index('idx_chat_user_time').on(table.userId, table.createdAt)]);

/** One row per upstream provider, so every function instance shares one cached response. */
export const providerCache = pgTable('provider_cache', {
  id: text().primaryKey(),
  matches: jsonb().$type<unknown[]>(),
  fetchedAt: timestamp('fetched_at', { withTimezone: true, mode: 'date' }),
  nextAttemptAt: timestamp('next_attempt_at', { withTimezone: true, mode: 'date' }).notNull(),
});
