/**
 * Default WebSocket handler — the connector.lua opens a WS to ws://127.0.0.1:16385/
 * and sends {type:"register", data: {...}} as its first message.
 *
 * Subsequent messages are SAMPResponse objects routed via handleSAMPResponse.
 *
 * Commands flow the other way: the server sends {id,type,data} JSON strings.
 */

import type { WebSocket } from "ws";
import type http from "node:http";
import {
  registerClient,
  unregisterClient,
  getClient,
} from "../../bridge/handlers/shared/registry.js";
import { handleSAMPResponse } from "../../bridge/handlers/shared/communication.js";
import type { ClientRegistration, SAMPResponse } from "../../bridge/types.js";

export async function WS(
  ws: WebSocket,
  _req: http.IncomingMessage,
): Promise<void> {
  let registeredClientId: string | null = null;

  ws.on("message", (raw) => {
    let msg: unknown;
    try {
      msg = JSON.parse(raw.toString());
    } catch {
      ws.send(
        JSON.stringify({
          id: "error",
          success: false,
          error: "invalid JSON",
        }),
      );
      return;
    }
    const m = msg as { type?: string; data?: unknown; id?: string };

    // First message must be {type:"register", data: ClientRegistration}.
    if (m.type === "register" && registeredClientId === null) {
      const reg = m.data as ClientRegistration;
      if (!reg || !reg.clientId) {
        ws.send(
          JSON.stringify({
            id: "register",
            success: false,
            error: "missing clientId",
          }),
        );
        return;
      }
      const client = registerClient({ ...reg, transport: "ws" });
      client.ws = ws;
      registeredClientId = client.clientId;
      ws.send(
        JSON.stringify({
          id: "register",
          success: true,
          output: { clientId: client.clientId },
        }),
      );
      return;
    }

    // Subsequent messages are responses to commands.
    if (m.id) {
      handleSAMPResponse(m as SAMPResponse);
      return;
    }
    // Unknown — ignore.
  });

  ws.on("close", () => {
    if (registeredClientId) {
      const c = getClient(registeredClientId);
      if (c) {
        c.ws = null;
        // Keep the client record around briefly so reconnects reuse the id.
        // Pending responses will time out naturally.
        // But if it's HTTP-capable, we leave it; otherwise drop after a grace.
        if (c.transport === "ws") {
          // Mark as disconnected but keep record for now.
          // (For simplicity we just leave it; the timeout on pending will fire.)
        }
      }
    }
  });

  ws.on("error", (e) => {
    console.error("[ws-fallback] error:", e);
  });
}
