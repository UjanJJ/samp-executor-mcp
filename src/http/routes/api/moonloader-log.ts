/**
 * GET /api/moonloader-log?lines=200&filter=error
 *   Returns the last N lines of moonloader.log.
 *   `filter` is a substring filter (case-insensitive).
 *
 * The connector asks Moonloader for the log path (typically
 * <GTA SA>/moonloader/moonloader.log) and tails it on demand.
 *
 * Returns: { ok, path, lines, totalLines, filteredLines }
 */

import http from "node:http";
import { dispatch } from "../../../bridge/handlers/shared/communication.js";
import { listClients } from "../../../bridge/handlers/shared/registry.js";
import { json, respondError } from "./_helpers.js";

export async function GET(
  req: http.IncomingMessage,
  res: http.ServerResponse,
): Promise<void> {
  const url = new URL(req.url ?? "/", "http://localhost");
  const lines = parseInt(url.searchParams.get("lines") ?? "200", 10);
  const filter = url.searchParams.get("filter") ?? "";

  const clients = listClients();
  if (clients.length === 0) {
    respondError(res, 503, "no SAMP client connected — cannot read moonloader.log");
    return;
  }
  try {
    const result = await dispatch<{
      path: string;
      lines: string[];
      totalLines: number;
      filteredLines: number;
    }>("get-moonloader-log", { lines, filter }, { timeoutMs: 5_000 });
    json(res, 200, { ok: true, ...result });
  } catch (e) {
    respondError(res, 500, (e as Error).message);
  }
}
