// Maintenance without cron (specs/ia-control.md): at startup, when the last run in
// `maintenance_runs` is older than MAINTENANCE_INTERVAL_MS, delete old quota rows
// and finished jobs, trim the cache and run the cleanup hooks other specs register
// (orphan sentences, specs/frases.md). Times come from `clock.now()`.
import { and, desc, inArray, lt } from "drizzle-orm";
import { aiJobs, aiUsage, maintenanceRuns } from "../db/_index";
import { db } from "../lib/client";
import { clock } from "../lib/clock";
import { logger } from "../lib/logger";
import { errorMessage } from "../lib/utils";
import { aiCacheStore } from "./cache";
import { MAINTENANCE_INTERVAL_MS, MAINTENANCE_RETENTION_MS } from "./config";
import { quotaDay } from "./reset-time";

/** A cleanup step; returns how many rows it removed. */
export type CleanupHook = (now: Date) => Promise<number>;

export type MaintenanceSummary = Record<string, number | string>;

export class Maintenance {
  private readonly hooks = new Map<string, CleanupHook>();

  /** Adds a cleanup step run by every maintenance after the built-in ones. */
  registerCleanup(name: string, hook: CleanupHook): void {
    if (this.hooks.has(name)) throw new Error(`Cleanup hook already registered: ${name}`);
    this.hooks.set(name, hook);
  }

  /** Runs the maintenance when due; returns its summary, or undefined when skipped. */
  async runIfDue(now: Date = clock.now()): Promise<MaintenanceSummary | undefined> {
    const [last] = await db
      .select({ ranAt: maintenanceRuns.ranAt })
      .from(maintenanceRuns)
      .orderBy(desc(maintenanceRuns.ranAt))
      .limit(1);
    if (last && now.getTime() - last.ranAt.getTime() <= MAINTENANCE_INTERVAL_MS) return undefined;
    return this.run(now);
  }

  async run(now: Date = clock.now()): Promise<MaintenanceSummary> {
    const cutoff = new Date(now.getTime() - MAINTENANCE_RETENTION_MS);
    const summary: MaintenanceSummary = {};

    const usage = await db.delete(aiUsage).where(lt(aiUsage.day, quotaDay(cutoff))).returning({ day: aiUsage.day });
    summary.aiUsage = usage.length;

    const jobs = await db
      .delete(aiJobs)
      .where(and(inArray(aiJobs.status, ["done", "failed"]), lt(aiJobs.updatedAt, cutoff)))
      .returning({ id: aiJobs.id });
    summary.aiJobs = jobs.length;

    summary.aiCache = await aiCacheStore.trim();

    // A failing hook is logged and recorded; it never stops the other steps
    for (const [name, hook] of this.hooks) {
      try {
        summary[name] = await hook(now);
      } catch (error) {
        logger.error({ error, hook: name }, "Maintenance cleanup hook failed");
        summary[name] = `error: ${errorMessage(error)}`;
      }
    }

    await db.insert(maintenanceRuns).values({ ranAt: now, summary });
    logger.info({ summary }, "Maintenance done");
    return summary;
  }
}

/** The app's maintenance, started from `startAiBackgroundWork()`. */
export const maintenance = new Maintenance();
