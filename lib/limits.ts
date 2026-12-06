import { queryOne } from "./db";
import { UserFacingError } from "./http";

/** Per-user daily quotas, configurable via env. Counted from existing tables. */
export function dailyLimits() {
  return {
    questions: positiveInt(process.env.CHAT_DAILY_LIMIT, 100),
    uploads: positiveInt(process.env.UPLOAD_DAILY_LIMIT, 20),
  };
}

export function positiveInt(value: string | undefined, fallback: number): number {
  const n = Number(value);
  return Number.isInteger(n) && n > 0 ? n : fallback;
}

async function countSince(sql: string, userId: string): Promise<number> {
  const row = await queryOne<{ n: string }>(sql, [userId]);
  return Number(row?.n ?? 0);
}

export async function assertCanAsk(userId: string): Promise<void> {
  const used = await countSince(
    `SELECT count(*) AS n FROM messages m JOIN chats c ON c.id = m.chat_id
     WHERE c.user_id = $1 AND m.role = 'user' AND m.created_at > NOW() - INTERVAL '24 hours'`,
    userId,
  );
  const limit = dailyLimits().questions;
  if (used >= limit) {
    throw new UserFacingError(`Daily limit reached (${limit} questions per 24 hours). Try again later.`, 429);
  }
}

export async function assertCanUpload(userId: string): Promise<void> {
  const used = await countSince(
    `SELECT count(*) AS n FROM documents WHERE user_id = $1 AND created_at > NOW() - INTERVAL '24 hours'`,
    userId,
  );
  const limit = dailyLimits().uploads;
  if (used >= limit) {
    throw new UserFacingError(`Daily limit reached (${limit} uploads per 24 hours). Try again later.`, 429);
  }
}
