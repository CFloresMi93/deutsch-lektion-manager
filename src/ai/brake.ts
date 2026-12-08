// Global AI brake state (specs/ia-control.md): stored in the database so it
// survives restarts. AI is unavailable while `unavailable_until` is ahead.
import { eq } from "drizzle-orm";
import { aiBrake } from "../db/_index";
import { AppError, HTTP_STATUS } from "../lib/appError";
import { db } from "../lib/client";
import { clock } from "../lib/clock";

const BRAKE_ROW_ID = 1;

/** 503 answered by every AI route while the brake is active. */
export class AiUnavailableError extends AppError {
  constructor() {
    super("AI is unavailable until the daily quota resets", HTTP_STATUS.SERVICE_UNAVAILABLE, "AI_UNAVAILABLE");
  }
}

class AiBrake {
  /** False while the global brake is active at `now`. */
  async isAvailable(now: Date = clock.now()): Promise<boolean> {
    const [row] = await db
      .select({ unavailableUntil: aiBrake.unavailableUntil })
      .from(aiBrake)
      .where(eq(aiBrake.id, BRAKE_ROW_ID));
    return !row || row.unavailableUntil.getTime() <= now.getTime();
  }

  /** Throws AI_UNAVAILABLE while the brake is active. */
  async assertAvailable(now: Date = clock.now()): Promise<void> {
    if (!(await this.isAvailable(now))) throw new AiUnavailableError();
  }
}

export const aiBrakeState = new AiBrake();
