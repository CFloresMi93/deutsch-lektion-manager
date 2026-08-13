import z from "zod";

const envSchema = z.object({
  PORT: z.coerce
    .number("Port variable env not found")
    .int("Port must be integer")
    .min(1000)
    .max(9999)
    .default(6020),
  DATABASE_URL: z.url("Database URL missing"),
  ENV: z.enum(["LOC", "DEV", "STAG", "PROD"]).default("LOC"),
  JWT_SECRET: z.string("JWT secret not found"),
  JWT_REFRESH: z.string("JWT refresh not found"),
  GEMINI_API_KEY: z.string("Gemini API key didn't found"),
});

export const env = envSchema.parse(process.env);
