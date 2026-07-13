import z from "zod";

const envSchema = z.object({
    PORT: z.coerce.number("Port variable env not found").int("Port must be integer").min(1000).max(9999).default(6020),
    DATABASE_URL: z.url("Database URL missing"),
    ENV: z.enum(["LOC", "DEV", "STAG", "PROD"]).default("LOC"),

})

export const env = envSchema.parse(process.env);