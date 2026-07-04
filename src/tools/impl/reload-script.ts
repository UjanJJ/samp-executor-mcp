/**
 * reload-script — re-inject a previously injected script.
 * Sets a global flag _G.RELOAD_REQUESTED[basename] = clock() that well-designed
 * scripts can check to terminate. Then loadfiles it again in a fresh thread.
 */

import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import {
  sendAndWait, stringify, toolTextResponse,
  withClientStamp, resolveClientId, type ToolRegister,
} from "../factory.js";
import { clientContextSchema } from "../schemas.js";

export const register: ToolRegister = (server) => {
  server.tool(
    "reload-script",
    "Re-inject a previously-injected script. Sets _G.RELOAD_REQUESTED[basename] = clock() so well-designed scripts can check it and terminate their loops. Then loadfiles the script again in a fresh Moonloader thread. Pattern for cooperative reload: in your script's main loop, check `if _G.RELOAD_REQUESTED and _G.RELOAD_REQUESTED['my.lua'] and _G.RELOAD_REQUESTED['my.lua'] > MY_START_TIME then return end`. Faster than full restart for iteration.",
    {
      basename: z.string().min(1).describe("Script filename (e.g. 'hp-monitor.lua')."),
      ...clientContextSchema.shape,
    },
    async (args) => {
      const clientId = resolveClientId(args.clientId);
      try {
        const result = await sendAndWait<unknown>({
          type: "reload-script",
          data: { basename: args.basename },
          clientId,
          timeoutMs: 5_000,
        });
        return toolTextResponse(withClientStamp(stringify(result), clientId));
      } catch (e) {
        return toolTextResponse(`reload-script failed: ${(e as Error).message}`);
      }
    },
  );
};
