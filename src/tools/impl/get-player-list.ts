/**
 * get-player-list — list SAMP stream-in players (the ones the local client
 * can see on the server). Returns each player's id, nickname, score, ping,
 * position, skin, HP, and vehicle (if any).
 *
 * Use summaryOnly=true for a compact count + nickname list.
 */

import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import {
  sendAndWait,
  formatToolText,
  stringify,
  toolTextResponse,
  withClientStamp,
  resolveClientId,
  type ToolRegister,
} from "../factory.js";
import { clientContextSchema, maxOutputCharsSchema, summaryOnlySchema } from "../schemas.js";

export const register: ToolRegister = (server) => {
  server.tool(
    "get-player-list",
    "List SAMP players currently streamed in for the local client (i.e. visible on the server). Returns each player's id, nickname, score, ping, position, skin, HP, and vehicle id (if driving). Use summaryOnly=true for a compact count + nickname-only list (cheaper).",
    {
      ...clientContextSchema?.shape,
      maxOutputChars: maxOutputCharsSchema,
      summaryOnly: summaryOnlySchema,
      radius: z
        .number()
        .min(0)
        .max(5000)
        .optional()
        .describe("Optional: only return players within this radius (in meters) of the local player."),
    },
    async (args) => {
      const clientId = resolveClientId(args.clientId);
      try {
        const result = await sendAndWait<unknown>({
          type: "get-player-list",
          data: { summaryOnly: args.summaryOnly, radius: args.radius },
          clientId,
          timeoutMs: 10_000,
        });
        const text = stringify(result);
        return toolTextResponse(
          withClientStamp(
            formatToolText(text, args.maxOutputChars ?? 6000),
            clientId,
          ),
        );
      } catch (e) {
        return toolTextResponse(`get-player-list failed: ${(e as Error).message}`);
      }
    },
  );
};
