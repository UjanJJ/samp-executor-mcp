/**
 * discover-server — actively probe the server for commands, RPCs, dialogs.
 * Runs /cmdlist, /help, /rules, /commands with RPC spy enabled for ~5s.
 * Returns: serverInfo, playersOnline, RPCs observed, snapshot timestamp.
 */

import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import {
  sendAndWait, formatToolText, stringify, toolTextResponse,
  withClientStamp, resolveClientId, type ToolRegister,
} from "../factory.js";
import { clientContextSchema, maxOutputCharsSchema } from "../schemas.js";

export const register: ToolRegister = (server) => {
  server.tool(
    "discover-server",
    "Actively probe the connected server: runs /cmdlist, /help, /rules, /commands sequentially with RPC spy enabled for ~5 seconds. Returns serverInfo, playersOnline, and a list of RPCs observed (direction, rpcId, rpcName, size). Use this ONCE when first connecting to a new server to understand its command surface and RPC traffic patterns. Subsequent calls are cheaper but still send the info commands — use sparingly to avoid spamming.",
    {
      ...clientContextSchema.shape,
      maxOutputChars: maxOutputCharsSchema,
    },
    async (args) => {
      const clientId = resolveClientId(args.clientId);
      try {
        const result = await sendAndWait<unknown>({
          type: "discover-server",
          clientId,
          timeoutMs: 30_000, // takes ~6s of chat + RPC observation
        });
        return toolTextResponse(
          withClientStamp(formatToolText(stringify(result), args.maxOutputChars ?? 6000), clientId),
        );
      } catch (e) {
        return toolTextResponse(`discover-server failed: ${(e as Error).message}`);
      }
    },
  );
};
