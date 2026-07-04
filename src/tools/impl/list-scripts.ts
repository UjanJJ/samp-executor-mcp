/**
 * list-scripts — list .lua files in the user's moonloader/ directory.
 *
 * The connector scans the moonloader folder and returns each file's path,
 * size, mtime, and SHA-256 source hash (so the server can detect changes).
 *
 * The server-side cache (script-source-store) is refreshed after this call.
 */

import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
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
    "list-scripts",
    "List all .lua files in the user's moonloader/ directory. Returns each file's path, size, mtime, and source hash. Use summaryOnly=true for just a count + path list. The server caches the sources server-side after this call so script-grep can run without round-trips.",
    {
      ...clientContextSchema?.shape,
      maxOutputChars: maxOutputCharsSchema,
      summaryOnly: summaryOnlySchema,
    },
    async (args) => {
      const clientId = resolveClientId(args.clientId);
      try {
        const result = await sendAndWait<unknown>({
          type: "list-scripts",
          data: { summaryOnly: args.summaryOnly },
          clientId,
          timeoutMs: 15_000,
        });
        const text = stringify(result);
        return toolTextResponse(
          withClientStamp(
            formatToolText(text, args.maxOutputChars ?? 6000),
            clientId,
          ),
        );
      } catch (e) {
        return toolTextResponse(`list-scripts failed: ${(e as Error).message}`);
      }
    },
  );
};
