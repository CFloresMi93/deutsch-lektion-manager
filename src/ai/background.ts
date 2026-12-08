// Background work started once after the migrations (index.ts, D027): the job
// worker picks up jobs left from before the restart. Never awaited: startup is
// not delayed.
import { jobWorker } from "./jobs/worker";

export function startAiBackgroundWork(): void {
  void jobWorker.wake();
}
