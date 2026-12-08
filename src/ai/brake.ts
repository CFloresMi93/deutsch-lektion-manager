// Global AI brake state (specs/ia-control.md): stored in the database so it
// survives restarts. AI is unavailable while `unavailable_until` is ahead.
import { eq } from "drizzle-orm";
import { aiBrake } from "../db/_index";
import { db } from "../lib/client";
import { clock } from "../lib/clock";

const BRAKE_ROW_ID = 1;

class AiBrake {
  /** False while the global brake is active at `now`. */
  async isAvailable(now: Date = clock.now()): Promise<boolean> {
    const [row] = await db
      .select({ unavailableUntil: aiBrake.unavailableUntil })
      .from(aiBrake)
      .where(eq(aiBrake.id, BRAKE_ROW_ID));
    return !row || row.unavailableUntil.getTime() <= now.getTime();
  }
}

export const aiBrakeState = new AiBrake();
