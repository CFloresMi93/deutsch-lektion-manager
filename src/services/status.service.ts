import { sql } from "drizzle-orm";
import { AppError, HTTP_STATUS } from "../lib/appError";
import { aiBrakeState } from "../ai/brake";
import { db } from "../lib/client";
import { logger } from "../lib/logger";
import { version } from "../../package.json";

class StatusError extends AppError {}

class StatusService {
  async check(verbose: boolean) {
    const database = await this.checkDatabase();
    const available = await aiBrakeState.isAvailable();

    return {
      status: "ok" as const,
      database,
      ai: { available },
      timestamp: new Date().toISOString(),
      ...(verbose && {
        uptimeSeconds: Math.round(process.uptime()),
        version,
      }),
    };
  }

  private async checkDatabase() {
    const start = performance.now();

    try {
      await db.execute(sql`select 1`);
    } catch (error) {
      logger.error({ error }, "Database health check failed");
      throw new StatusError(
        "Database is unavailable",
        HTTP_STATUS.SERVICE_UNAVAILABLE,
        "DATABASE_UNAVAILABLE",
      );
    }

    return {
      status: "up" as const,
      latencyMs: Math.round(performance.now() - start),
    };
  }
}

export const statusService = new StatusService();
