import { env } from "./src/validators/env";
import { logger } from "./src/lib/logger";
import { db } from "./src/lib/client";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { app } from "./src/app";
import { wordEnrichmentService } from "./src/services/word-enrichment.service";

try {
  logger.info("Iniciando servicios de backend Deutsch LektionsManager...");

  // await migrate(db, { migrationsFolder: "./drizzle" })

  // const server = Bun.serve({
  //   port: env.PORT,
  //   fetch: app.fetch,
  // });

  //logger.info(`Deutsch LektionsManager backend listening on port ${server.port}`);

  const response = await wordEnrichmentService.enrichWordOrGetFromDb({
    word: "warten"
  })

  console.dir(response,{ depth: null })
  process.exit(0)
} catch (error) {
  logger.error({ error }, "Deutsch lektion manager can't stand up");
  process.exit(1);
}
