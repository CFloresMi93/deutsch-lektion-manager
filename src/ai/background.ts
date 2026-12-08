// Background work started once after the migrations (index.ts, D027): the job
// worker picks up jobs left from before the restart and the maintenance runs if
// due. Never awaited: startup is not delayed.
import { logger } from "../lib/logger";
import { jobWorker } from "./jobs/worker";
import { maintenance } from "./maintenance";

export function startAiBackgroundWork(): void {
  void jobWorker.wake();
  maintenance.runIfDue().catch((error) => logger.error({ error }, "Maintenance failed"));
}
