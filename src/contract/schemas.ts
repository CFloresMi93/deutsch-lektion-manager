// Zod schemas of the response bodies as the app sends them today (JSON form:
// dates are ISO strings). They describe the real responses; never change a
// response to fit a schema here.
import { z } from "zod";

/** `{ message, data }`: every successful response except `GET /health`. */
export const successBody = <T extends z.ZodType>(data: T) =>
  z.strictObject({ message: z.string(), data });

/** `{ message, code }`: errors raised as AppError (handleControllerError). */
export const errorBody = (codes: [string, ...string[]]) =>
  z.strictObject({ message: z.string(), code: z.enum(codes) });

/** `{ message }`: errors written directly by authGuard and the 404 handler. */
export const messageBody = z.strictObject({ message: z.string() });

/** Body that @hono/zod-validator sends when the input does not validate (400). */
export const validationErrorBody = z.strictObject({
  success: z.literal(false),
  error: z.strictObject({
    name: z.literal("ZodError"),
    // JSON text of the Zod issues
    message: z.string(),
  }),
});

const isoDateTime = z.iso.datetime({ offset: true });

/** A user without its password hash. */
export const userSchema = z.strictObject({
  id: z.uuid(),
  name: z.string(),
  email: z.string(),
  createdAt: isoDateTime,
  updatedAt: isoDateTime,
});

/** Plain API key, returned only on register and login. */
export const apiKeySchema = z.strictObject({
  key: z.string(),
  expiresAt: isoDateTime,
});

export const authResultSchema = z.strictObject({
  user: userSchema,
  apiKey: apiKeySchema,
});

export const healthBody = z.strictObject({ status: z.literal("ok") });

export const statusSchema = z.strictObject({
  status: z.literal("ok"),
  database: z.strictObject({
    status: z.literal("up"),
    latencyMs: z.number().int(),
  }),
  timestamp: isoDateTime,
  // only with ?verbose=true
  uptimeSeconds: z.number().int().optional(),
  version: z.string().optional(),
});

export const powChallengeSchema = z.strictObject({
  nonce: z.string(),
  difficulty: z.number().int(),
});
