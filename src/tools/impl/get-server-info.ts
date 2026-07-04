/**
 * get-server-info — current SAMP server info (hostname, IP:port, players, mode, map).
 */

import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import {
  sendAndWait,
  formatToolText,
  stringify,
  toolTextResponse,
  withClientStamp,
  resolveClientId,
  type ToolRegister,
} from "../factory.js";
import { clientContextSchema } from "../schemas.js";

export const register: ToolRegister = (server) => {
  server.tool(
    "get-server-info",
    "Get information about the SAMP server the client is currently connected to: hostname, IP:port, current/max players, game mode, map name, ping, and connection state. If not connected, returns 'not connected'.",
    { ...clientContextSchema?.shape },
    async (args) => {
      const clientId = resolveClientId(args.clientId);
      try {
        const result = await sendAndWait<unknown>({
          type: "get-server-info",
          clientId,
          timeoutMs: 5_000,
        });
        const text = stringify(result);
        return toolTextResponse(
          withClientStamp(formatToolText(text, 2000), clientId),
        );
      } catch (e) {
        return toolTextResponse(`get-server-info failed: ${(e as Error).message}`);
      }
    },
  );
};
