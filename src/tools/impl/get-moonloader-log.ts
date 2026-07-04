/**
 * get-moonloader-log — tail of moonloader.log for debugging crashed scripts.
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
    "get-moonloader-log",
    "Tail the last N lines of moonloader.log (typically GTA SA\\moonloader\\moonloader.log). Use this when an injected script crashes — the error stack trace will appear here. Filter by substring (case-insensitive) to find specific errors. Critical for debugging: the in-game console doesn't always show full stack traces.",
    {
      lines: z.number().int().min(10).max(2000).default(200).describe("Number of recent lines to fetch."),
      filter: z.string().default("").optional().describe("Substring filter (case-insensitive). e.g. 'error', 'crash', '[my-script]', 'exception'."),
      ...clientContextSchema.shape,
      maxOutputChars: maxOutputCharsSchema,
    },
    async (args) => {
      const clientId = resolveClientId(args.clientId);
      try {
        const result = await sendAndWait<unknown>({
          type: "get-moonloader-log",
          data: { lines: args.lines, filter: args.filter },
          clientId,
          timeoutMs: 5_000,
        });
        return toolTextResponse(
          withClientStamp(formatToolText(stringify(result), args.maxOutputChars ?? 6000), clientId),
        );
      } catch (e) {
        return toolTextResponse(`get-moonloader-log failed: ${(e as Error).message}`);
      }
    },
  );
};
