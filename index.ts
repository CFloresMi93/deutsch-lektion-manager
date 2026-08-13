import { env } from "./src/validators/env";
import { logger } from "./src/lib/logger";
import { db } from "./src/lib/client";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { aiService } from "./src/services/ai.service";

try {
  logger.info("Iniciando servicios de backend Deutsch LektionsManager...");

  const word = await aiService.enrichWord({
    word: "sprechen",
    //context: "Im Restaurant gibt es viele Gerichte",
  });

  console.dir(word, { depth: null, colors: true });

  process.exit(0);

  //await migrate(db, { migrationsFolder: "./drizzle" })
} catch (error) {
  logger.error("Deutsch lektion manager can't stand up");
  process.exit(1);
}
