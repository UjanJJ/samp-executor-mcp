/**
 * send-chat — send a chat message or command to the server.
 *
 * If the message starts with '/' it is treated as a command (e.g. "/help").
 * Otherwise it's sent as a chat message (subject to server-side filtering).
 */

import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import {
  sendAndWait,
  stringify,
  toolTextResponse,
  withClientStamp,
  resolveClientId,
  type ToolRegister,
} from "../factory.js";
import { clientContextSchema } from "../schemas.js";

export const register: ToolRegister = (server) => {
  server.tool(
    "send-chat",
    "Send a chat message or command to the SAMP server. If the message starts with '/', it's sent as a command (e.g. '/help', '/login mypassword'). Otherwise sent as regular chat. Subject to server-side rate limiting and filtering.",
    {
      message: z.string().min(1).max(144),
      ...clientContextSchema?.shape,
    },
    async (args) => {
      const clientId = resolveClientId(args.clientId);
      try {
        const result = await sendAndWait<unknown>({
          type: "send-chat",
          data: { message: args.message },
          clientId,
          timeoutMs: 5_000,
        });
        return toolTextResponse(
          withClientStamp(stringify(result), clientId),
        );
      } catch (e) {
        return toolTextResponse(`send-chat failed: ${(e as Error).message}`);
      }
    },
  );
};
