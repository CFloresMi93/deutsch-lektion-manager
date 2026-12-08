// Per-user daily AI quotas (specs/ia-control.md): a unit is reserved before
// calling the AI and given back if the call fails. Days are Pacific days.
import { and, eq, gt, sql } from "drizzle-orm";
import { aiUsage } from "../db/_index";
import { AppError, HTTP_STATUS } from "../lib/appError";
import { db } from "../lib/client";
import { clock } from "../lib/clock";
import { QUOTA_FUNCTIONS } from "../contract/values";
import { aiBrakeState } from "./brake";
import { DAILY_QUOTAS, type QuotaFunction } from "./config";
import { nextQuotaReset, quotaDay } from "./reset-time";

export class QuotaExceededError extends AppError {
  constructor() {
    super("Daily AI quota exceeded", HTTP_STATUS.TOO_MANY_REQUESTS, "QUOTA_EXCEEDED");
  }
}

/** One reserved unit; `release` gives it back to the day it was taken from. */
export type QuotaReservation = { userId: string; fn: QuotaFunction; day: string };

class AiQuota {
  /**
   * Takes one unit of `fn` for the user's current day, atomically: two
   * concurrent requests can never pass the limit. Throws QUOTA_EXCEEDED.
   */
  async reserve(userId: string, fn: QuotaFunction, now: Date = clock.now()): Promise<QuotaReservation> {
    const day = quotaDay(now);
    const limit = DAILY_QUOTAS[fn];
    const rows = await db
      .insert(aiUsage)
      .values({ userId, day, function: fn, count: 1 })
      .onConflictDoUpdate({
        target: [aiUsage.userId, aiUsage.day, aiUsage.function],
        set: { count: sql`${aiUsage.count} + 1` },
        setWhere: sql`${aiUsage.count} < ${limit}`,
      })
      .returning({ count: aiUsage.count });
    if (rows.length === 0) throw new QuotaExceededError();
    return { userId, fn, day };
  }

  /** Gives back a reserved unit (the AI call failed). */
  async release({ userId, fn, day }: QuotaReservation): Promise<void> {
    await db
      .update(aiUsage)
      .set({ count: sql`${aiUsage.count} - 1` })
      .where(and(eq(aiUsage.userId, userId), eq(aiUsage.day, day), eq(aiUsage.function, fn), gt(aiUsage.count, 0)));
  }

  /** Reserves a unit, runs `call` and gives the unit back if it throws. */
  async consume<T>(userId: string, fn: QuotaFunction, call: () => Promise<T>): Promise<T> {
    const reservation = await this.reserve(userId, fn);
    try {
      return await call();
    } catch (error) {
      await this.release(reservation);
      throw error;
    }
  }

  /** The user's usage of the current day (`AiQuota` of specs/api-v2.md). */
  async summary(userId: string, now: Date = clock.now()) {
    const day = quotaDay(now);
    const [rows, available] = await Promise.all([
      db
        .select({ fn: aiUsage.function, count: aiUsage.count })
        .from(aiUsage)
        .where(and(eq(aiUsage.userId, userId), eq(aiUsage.day, day))),
      aiBrakeState.isAvailable(now),
    ]);
    const used = new Map(rows.map((row) => [row.fn, row.count]));
    const functions = Object.fromEntries(
      QUOTA_FUNCTIONS.map((fn) => [fn, { used: used.get(fn) ?? 0, limit: DAILY_QUOTAS[fn] }]),
    ) as Record<QuotaFunction, { used: number; limit: number }>;

    return { available, resetsAt: nextQuotaReset(now).toISOString(), functions };
  }
}

export const aiQuota = new AiQuota();
