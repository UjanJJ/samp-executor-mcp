/**
 * GET /poll?clientId=... — long-poll endpoint for HTTP-mode clients.
 *
 * Returns a JSON array of queued commands. If none are queued, holds the
 * request open (up to HTTP_POLL_TIMEOUT) waiting for commands to arrive.
 */

import http from "node:http";
import { getClient } from "../../bridge/handlers/shared/registry.js";
import { HTTP_POLL_TIMEOUT } from "../../bridge/types.js";

export async function GET(
  req: http.IncomingMessage,
  res: http.ServerResponse,
): Promise<void> {
  const url = new URL(req.url ?? "/poll", "http://localhost");
  const clientId = url.searchParams.get("clientId");
  if (!clientId) {
    res.writeHead(400, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ error: "missing clientId" }));
    return;
  }
  const client = getClient(clientId);
  if (!client) {
    res.writeHead(404, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ error: `unknown client ${clientId}` }));
    return;
  }

  // Drain immediately if anything is queued.
  if (client.pendingHttpCommands.length > 0) {
    const cmds = client.pendingHttpCommands.splice(0);
    client.lastSeen = Date.now();
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify(cmds));
    return;
  }

  // Hold the request open until something arrives or we time out.
  client.lastSeen = Date.now();
  const timer = setTimeout(() => {
    if (client.pendingPollResolve === resolver) {
      client.pendingPollResolve = null;
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end("[]");
    }
  }, HTTP_POLL_TIMEOUT);

  const resolver = (cmds: { id: string; type: string; data: unknown }[]) => {
    clearTimeout(timer);
    client.lastSeen = Date.now();
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify(cmds));
  };
  client.pendingPollResolve = resolver;

  // If the client disconnects mid-poll, give up.
  req.on("close", () => {
    clearTimeout(timer);
    if (client.pendingPollResolve === resolver) {
      client.pendingPollResolve = null;
      try {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end("[]");
      } catch {
        /* response already sent */
      }
    }
  });
}
