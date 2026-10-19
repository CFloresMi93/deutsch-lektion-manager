import { z } from "zod";

// Query strings arrive as text, so only "true"/"false" are accepted
export const statusQuerySchema = z.object({
  verbose: z
    .enum(["true", "false"])
    .optional()
    .transform((value) => value === "true"),
});
