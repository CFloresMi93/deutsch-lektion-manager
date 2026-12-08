import { env } from "./src/validators/env";
import { logger } from "./src/lib/logger";
import { db } from "./src/lib/client";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { app } from "./src/app";
import { startAiBackgroundWork } from "./src/ai/background";

try {
  logger.info("Iniciando servicios de backend Deutsch LektionsManager...");

  await migrate(db, { migrationsFolder: "./drizzle" })

  startAiBackgroundWork();

  const server = Bun.serve({
    port: env.PORT,
    fetch: app.fetch,
  });

  logger.info(`Deutsch LektionsManager backend listening on port ${server.port}`);

} catch (error) {
  logger.error({ error }, "Deutsch lektion manager can't stand up");
  process.exit(1);
}
