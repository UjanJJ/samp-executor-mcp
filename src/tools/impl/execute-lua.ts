/**
 * execute-lua — fire-and-forget Lua execution in the Moonloader environment.
 * The model is expected to verify side effects with other tools (e.g.
 * get-local-player, get-console-output, get-rpc-spy-logs).
 *
 * For code that returns a value, use eval-return instead.
 */

import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import {
  sendFireAndForget,
  toolTextResponse,
  resolveClientId,
  type ToolRegister,
} from "../factory.js";
import { clientContextSchema } from "../schemas.js";

export const register: ToolRegister = (server) => {
  server.tool(
    "execute-lua",
    "Run Lua 5.1 code in the connected Moonloader environment. FIRE-AND-FORGET: no return value is captured. For code that returns a value, use eval-return instead. The Lua runs in the connector's thread with full access to SAMP functions, memory read/write helpers, and Moonloader APIs (bit, memory, raknet, samp, etc.).",
    {
      code: z
        .string()
        .min(1)
        .describe("Lua 5.1 source. Will be wrapped in loadstring()() — wrap in a function if you need local scoping."),
      ...clientContextSchema?.shape,
    },
    async ({ code, ...rest }) => {
      const clientId = resolveClientId(rest.clientId);
      const r = sendFireAndForget("execute", { code }, clientId);
      if (!r.ok) {
        return toolTextResponse(`execute-lua failed: ${r.error}`);
      }
      return toolTextResponse(
        "execute-lua dispatched (fire-and-forget). Verify side effects with other tools.",
      );
    },
  );
};
