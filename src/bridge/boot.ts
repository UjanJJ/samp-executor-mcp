/**
 * Boot — starts the primary bridge server. No primary/secondary split for now
 * (the user runs everything on the same Windows host).
 *
 * If port is busy, we exit with a clear error.
 */

import { startPrimary } from "./handlers/server/primary.js";

export function boot(): void {
  startPrimary();
}
