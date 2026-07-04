/**
 * watch-script-output — capture print() output from an injected script.
 * The connector overrides print() to track which script (by debug traceback)
 * emitted each line. Returns lines with lineId, text, timestamp.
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
    "watch-script-output",
    "Retrieve print() output from a specific injected script. The connector overrides print() and uses debug.traceback to attribute each line to its source script (matched by filename in moonloader/). Use basename='my_script.lua' to query. Use sinceId for incremental polling. Use this after inject-lua-script to verify the script is running and see its print output without checking the game console.",
    {
      basename: z.string().min(1).describe("Script filename (e.g. 'hp-monitor.lua')."),
      sinceId: z.number().int().min(0).default(0).describe("Only return lines with lineId > sinceId."),
      limit: z.number().int().min(1).max(500).default(100),
      ...clientContextSchema.shape,
      maxOutputChars: maxOutputCharsSchema,
    },
    async (args) => {
      const clientId = resolveClientId(args.clientId);
      try {
        const result = await sendAndWait<unknown>({
          type: "watch-script-output",
          data: { basename: args.basename, sinceId: args.sinceId, limit: args.limit },
          clientId,
          timeoutMs: 5_000,
        });
        return toolTextResponse(
          withClientStamp(formatToolText(stringify(result), args.maxOutputChars ?? 6000), clientId),
        );
      } catch (e) {
        return toolTextResponse(`watch-script-output failed: ${(e as Error).message}`);
      }
    },
  );
};
