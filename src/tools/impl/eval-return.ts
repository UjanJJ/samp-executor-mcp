/**
 * eval-return — run Lua that RETURNS a value, get the result back.
 * The connector serializes the returned value via its bounded LuaEncode
 * (depth 8, entries 60, strings 500 chars).
 *
 * This is the workhorse "evaluate and inspect" primitive.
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
    "eval-return",
    "Run Lua 5.1 code that returns a value, and get the serialized result back. The connector serializes the return value with bounded depth/entries/string length (depth 8, 60 entries, 500 chars per string). Use this for inspection: read table fields, query samp functions, evaluate expressions. For fire-and-forget side effects, use execute-lua.",
    {
      code: z
        .string()
        .min(1)
        .describe('Lua 5.1 expression or block that returns a value. Will be wrapped as loadstring("return "..code)(). Example: "sampGetPlayerIdByNickname(\'Player_1\')" returns a number.'),
      ...clientContextSchema?.shape,
      maxOutputChars: maxOutputCharsSchema,
    },
    async ({ code, ...rest }) => {
      const clientId = resolveClientId(rest.clientId);
      try {
        const result = await sendAndWait<unknown>({
          type: "eval-return",
          data: { code },
          clientId,
          timeoutMs: 15_000,
        });
        const text = stringify(result);
        const truncated = formatToolText(text, rest.maxOutputChars ?? 6000);
        return toolTextResponse(withClientStamp(truncated, clientId));
      } catch (e) {
        return toolTextResponse(`eval-return failed: ${(e as Error).message}`);
      }
    },
  );
};
