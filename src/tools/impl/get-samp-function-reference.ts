/**
 * get-samp-function-reference — search SAMP/Moonloader API by keyword.
 * Searches a built-in mini-DB of ~50 common functions. Returns name, category,
 * signature, description. Use this when you need to know "what function does X?"
 * e.g. query="health" returns getPlayerHealth, sampSetPlayerHealth, etc.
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
    "get-samp-function-reference",
    "Search the built-in SAMP/Moonloader function reference by keyword. Returns matching functions with name, category, signature, and description. Use this when you need to discover the right function: e.g. query='health' returns getPlayerHealth, sampSetPlayerHealth; query='dialog' returns sampSendDialogResponse, sampIsDialogActive, sampGetDialogCaption. The mini-DB covers ~50 common functions across categories: chat, players, connection, raknet, world, camera, input, vehicle, player, memory, core. For exhaustive reference, read resources/samp-functions.json.",
    {
      query: z.string().min(1).describe("Substring to search (matched against function name, description, and category). e.g. 'health', 'dialog', 'vehicle', 'rpc'."),
      ...clientContextSchema.shape,
      maxOutputChars: maxOutputCharsSchema,
    },
    async (args) => {
      const clientId = resolveClientId(args.clientId);
      try {
        const result = await sendAndWait<unknown>({
          type: "get-samp-function-reference",
          data: { query: args.query },
          clientId,
          timeoutMs: 3_000,
        });
        return toolTextResponse(
          withClientStamp(formatToolText(stringify(result), args.maxOutputChars ?? 6000), clientId),
        );
      } catch (e) {
        return toolTextResponse(`get-samp-function-reference failed: ${(e as Error).message}`);
      }
    },
  );
};
