/**
 * get-event-history — recent server events captured passively.
 * The connector hooks sampev onShowDialog/onPlayerChat/onServerJoin/onServerQuit/
 * onPlayerDeath/onChatMessage and stores them in a ring buffer (500 events).
 * Use this to see what recently happened: dialog opens, chat messages, joins.
 */

import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import {
  sendAndWait, formatToolText, stringify, toolTextResponse,
  withClientStamp, resolveClientId, type ToolRegister,
} from "../factory.js";
import { clientContextSchema, maxOutputCharsSchema } from "../schemas.js";

export const register: ToolRegister = (server) => {
  server.tool(
    "get-event-history",
    "Retrieve recent server events captured passively by the connector (it hooks sampev onShowDialog, onPlayerChat, onServerJoin, onServerQuit, onPlayerDeath, onChatMessage). Use sinceId for incremental polling (returns events with eventId > sinceId). Use filter to match event name substring (e.g. 'Dialog', 'Chat', 'Join'). Use this to understand what recently happened on the server — useful for context before responding to a dialog or following chat activity.",
    {
      sinceId: z.number().int().min(0).default(0).describe("Only return events with eventId > sinceId. Use the nextEventId from the previous response for incremental polling."),
      limit: z.number().int().min(1).max(500).default(50),
      filter: z.string().optional().describe("Substring filter on event name (e.g. 'Dialog', 'Chat', 'Join', 'Death')."),
      ...clientContextSchema.shape,
      maxOutputChars: maxOutputCharsSchema,
    },
    async (args) => {
      const clientId = resolveClientId(args.clientId);
      try {
        const result = await sendAndWait<unknown>({
          type: "get-event-history",
          data: { sinceId: args.sinceId, limit: args.limit, filter: args.filter },
          clientId,
          timeoutMs: 5_000,
        });
        return toolTextResponse(
          withClientStamp(formatToolText(stringify(result), args.maxOutputChars ?? 6000), clientId),
        );
      } catch (e) {
        return toolTextResponse(`get-event-history failed: ${(e as Error).message}`);
      }
    },
  );
};
