import z from "zod";

const envSchema = z.object({
  PORT: z.coerce
    .number("Port variable env not found")
    .int("Port must be integer")
    .min(1000)
    .max(9999)
    .default(6020),
  ENV: z.enum(["LOC", "DEV", "STAG", "PROD"]).default("LOC"),
  DATABASE_URL: z.url("Database URL missing"),
  POSTGRES_USER: z.string("Postgres user did't found"),
  POSTGRES_PASSWORD: z.string("Postgres password did't found"),
  POSTGRES_DB: z.string("Postgres database did't found"),
  GEMINI_API_KEY: z.string("Gemini API key didn't found"),
});

export const env = envSchema.parse(process.env);
