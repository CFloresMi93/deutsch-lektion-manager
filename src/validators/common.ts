import { z } from "zod";

/** Comma-separated UUIDs of a query string: 1–`max` ids, duplicates dropped (order kept). */
export const uuidListQuery = (max: number) =>
  z
    .string()
    .transform((value) => value.split(",").map((id) => id.trim()).filter(Boolean))
    .pipe(z.array(z.uuid()).min(1).max(max))
    .transform((ids) => [...new Set(ids)]);
