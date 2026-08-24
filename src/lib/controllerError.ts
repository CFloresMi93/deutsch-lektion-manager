import type { Context } from "hono";
import { AppError, HTTP_STATUS } from "./appError";
import { logger } from "./logger";

export function handleControllerError(
  c: Context,
  error: unknown,
  fallbackMessage: string,
) {
  if (error instanceof AppError) {
    return c.json({ message: error.message, code: error.code }, error.status);
  }

  // Postgres unique_violation: never leak raw constraint/table details to the
  // client. Drizzle wraps the raw postgres error in a DrizzleQueryError, so
  // the pg error code lives on `.cause.code`, not on the error itself.
  const pgCode = (error as any)?.code ?? (error as any)?.cause?.code;
  if (pgCode === "23505") {
    logger.warn({ error }, "Unique constraint violation");
    return c.json(
      { message: "A record with these values already exists", code: "DUPLICATE_RECORD" },
      HTTP_STATUS.CONFLICT,
    );
  }

  logger.error({ error }, fallbackMessage);
  return c.json(
    { message: fallbackMessage, code: "INTERNAL_ERROR" },
    HTTP_STATUS.INTERNAL_SERVER_ERROR,
  );
}
