/**
 * list-templates — list available Lua script templates.
 * Templates live in the templates/ directory of the samp-mcp project.
 */

import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import {
  sendAndWait, stringify, toolTextResponse,
  withClientStamp, resolveClientId, type ToolRegister,
} from "../factory.js";
import { clientContextSchema } from "../schemas.js";

export const register: ToolRegister = (server) => {
  server.tool(
    "list-templates",
    "List available Lua script templates (from the templates/ directory). Each template is a ready-to-adapt starting point. After picking one, fetch its source via get-template, modify as needed, save via save-lua-script, then inject via inject-lua-script. Available templates: hp-monitor, anti-afk, dialog-responder, server-spy, esp, auto-drive.",
    { ...clientContextSchema.shape },
    async (args) => {
      const clientId = resolveClientId(args.clientId);
      try {
        const result = await sendAndWait<unknown>({
          type: "list-templates",
          clientId,
          timeoutMs: 3_000,
        });
        return toolTextResponse(withClientStamp(stringify(result), clientId));
      } catch (e) {
        return toolTextResponse(`list-templates failed: ${(e as Error).message}`);
      }
    },
  );
};
