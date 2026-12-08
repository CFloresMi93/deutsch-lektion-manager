import { AppError, HTTP_STATUS } from "../lib/appError";
import { aiBrakeState } from "../ai/brake";
import { databaseStorage } from "../ai/storage";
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
    let size;

    try {
      // The size query doubles as the connectivity check
      size = await databaseStorage.size();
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
      ...size,
    };
  }
}

export const statusService = new StatusService();
