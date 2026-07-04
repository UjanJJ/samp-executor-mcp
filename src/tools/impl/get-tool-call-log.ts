/**
 * get-tool-call-log — recent MCP tool calls (audit log).
 * Reads from the same ring buffer as /api/tool-calls.
 */

import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import {
  formatToolText, stringify, toolTextResponse,
  withClientStamp, type ToolRegister,
} from "../factory.js";
import { maxOutputCharsSchema } from "../schemas.js";
import {
  listToolCalls,
  getToolCallStats,
  clearToolCalls,
} from "../../bridge/handlers/shared/tool-call-recorder.js";

export const register: ToolRegister = (server) => {
  server.tool(
    "get-tool-call-log",
    "Retrieve recent MCP tool calls (audit log). Records: tool name, args preview (500 chars), clientId, startedAt, durationMs, success, error, outputSize. Action 'list' returns last N entries; 'stats' returns aggregate (count, success rate, avg/p95/max latency, top tools, recent errors); 'clear' empties the log. Useful for debugging 'what did I just do?' and for performance monitoring.",
    {
      action: z.enum(["list", "stats", "clear"]).default("list"),
      limit: z.number().int().min(1).max(500).default(50).optional(),
      maxOutputChars: maxOutputCharsSchema,
    },
    async (args) => {
      try {
        let result: unknown;
        if (args.action === "list") {
          result = { calls: listToolCalls(args.limit ?? 50) };
        } else if (args.action === "stats") {
          result = getToolCallStats();
        } else {
          clearToolCalls();
          result = { cleared: true };
        }
        return toolTextResponse(
          withClientStamp(formatToolText(stringify(result), args.maxOutputChars ?? 6000)),
        );
      } catch (e) {
        return toolTextResponse(`get-tool-call-log failed: ${(e as Error).message}`);
      }
    },
  );
};
