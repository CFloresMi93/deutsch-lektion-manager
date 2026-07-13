import { env } from "./src/validators/env";
import { logger } from "./src/lib/logger";
import { db } from "./src/lib/client";
import { migrate } from "drizzle-orm/postgres-js/migrator";

try {

    logger.info("Iniciando servicios de backend Deutsch LektionsManager...")

    await migrate(db, { migrationsFolder: "./drizzle" })


} catch (error) {

}