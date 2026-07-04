/**
 * GET /health — simple liveness probe.
 */

import http from "node:http";
import { listClients } from "../../bridge/handlers/shared/registry.js";

export async function GET(
  _req: http.IncomingMessage,
  res: http.ServerResponse,
): Promise<void> {
  res.writeHead(200, { "Content-Type": "application/json" });
  res.end(JSON.stringify({ ok: true, clients: listClients().length }));
}
