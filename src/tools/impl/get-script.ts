/**
 * get-script — fetch the source of a single .lua file from moonloader/.
 *
 * Path is relative to the moonloader/ directory (e.g. "my_script.lua" or
 * "libs/utils.lua"). Supports line pagination via startLine / endLine /
 * maxLines.
 *
 * The returned source is also cached server-side for script-grep.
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
import { clientContextSchema, maxOutputCharsSchema } from "../schemas.js";

export const register: ToolRegister = (server) => {
  server.tool(
    "get-script",
    "Fetch the source of a single .lua file from the moonloader/ directory. Path is relative to moonloader/ (e.g. 'my_script.lua' or 'libs/utils.lua'). Supports line pagination via startLine/endLine/maxLines. Source is also cached server-side for script-grep.",
    {
      path: z.string().min(1).describe("Relative path under moonloader/."),
      startLine: z.number().int().min(1).default(1).optional(),
      endLine: z.number().int().min(1).optional(),
      maxLines: z.number().int().min(1).max(2000).default(200).optional(),
      ...clientContextSchema?.shape,
      maxOutputChars: maxOutputCharsSchema,
    },
    async (args) => {
      const clientId = resolveClientId(args.clientId);
      try {
        const result = await sendAndWait<unknown>({
          type: "get-script",
          data: {
            path: args.path,
            startLine: args.startLine,
            endLine: args.endLine,
            maxLines: args.maxLines,
          },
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
        return toolTextResponse(`get-script failed: ${(e as Error).message}`);
      }
    },
  );
};
