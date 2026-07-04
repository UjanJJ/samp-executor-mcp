/**
 * GET /api/clients — list connected SAMP clients (for the website's live status panel).
 * Mirrors the registry's listClients() with a JSON shape suitable for the UI.
 */

import http from "node:http";
import { listClients } from "../../../bridge/handlers/shared/registry.js";

export async function GET(
  _req: http.IncomingMessage,
  res: http.ServerResponse,
): Promise<void> {
  const all = listClients();
  const clients = all.map((c) => ({
    clientId: c.clientId,
    nickname: c.nickname,
    sampVersion: c.sampVersion,
    serverIp: c.serverIp,
    serverPort: c.serverPort,
    hostname: c.hostname,
    transport: c.transport,
    connectedAt: c.connectedAt,
    lastSeen: c.lastSeen,
    pending: c.pending.size,
  }));
  res.writeHead(200, { "Content-Type": "application/json" });
  res.end(
    JSON.stringify({
      ok: true,
      count: clients.length,
      activeClientId: all[0]?.clientId ?? null,
      clients,
    }),
  );
}
