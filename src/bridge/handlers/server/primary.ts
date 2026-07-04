/**
 * Primary server — boots an HTTP server on BRIDGE_PORT, then upgrades
 * WebSocket connections on the same port.
 *
 * Routes are auto-discovered via the file-system router (see src/http/router.ts).
 */

import http from "node:http";
import { WebSocketServer } from "ws";
import { BRIDGE_PORT } from "../../types.js";
import { routeRequest, routeWS } from "../../../http/router.js";

export function startPrimary(): http.Server {
  const server = http.createServer(async (req, res) => {
    // CORS — the bridge is localhost-only and used by Lua scripts; relax CORS.
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type");
    if (req.method === "OPTIONS") {
      res.writeHead(204);
      res.end();
      return;
    }
    try {
      await routeRequest(req, res);
    } catch (e) {
      res.writeHead(500, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: String(e) }));
    }
  });

  const wss = new WebSocketServer({ server, path: "/" });

  wss.on("connection", (ws, req) => {
    routeWS(ws, req).catch((e: unknown) => {
      // Log and close.
      console.error("[ws] error:", e);
      try {
        ws.close();
      } catch {
        /* ignore */
      }
    });
  });

  server.listen(BRIDGE_PORT, "127.0.0.1", () => {
    console.error(
      `[samp-mcp] bridge listening on http://127.0.0.1:${BRIDGE_PORT} (ws + http)`,
    );
  });

  server.on("error", (e: unknown) => {
    console.error("[bridge] server error:", e);
  });

  return server;
}
