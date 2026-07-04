/**
 * get-game-info — SAMP version/build info, Moonloader version, and gta_sa.exe
 * version. Useful to verify the client is on 0.3.7 R3 before doing memory ops.
 */

import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import {
  sendAndWait,
  stringify,
  toolTextResponse,
  withClientStamp,
  resolveClientId,
  type ToolRegister,
} from "../factory.js";
import { clientContextSchema } from "../schemas.js";

export const register: ToolRegister = (server) => {
  server.tool(
    "get-game-info",
    "Get build/version info: SAMP version (e.g. 0.3.7 R3), Moonloader version, GTA SA exe version, and a list of detected SAMP/RakNet struct base addresses (for memory inspection). Call this first if you're unsure which SAMP version the client is on.",
    { ...clientContextSchema?.shape },
    async (args) => {
      const clientId = resolveClientId(args.clientId);
      try {
        const result = await sendAndWait<unknown>({
          type: "get-game-info",
          clientId,
          timeoutMs: 5_000,
        });
        return toolTextResponse(
          withClientStamp(stringify(result), clientId),
        );
      } catch (e) {
        return toolTextResponse(`get-game-info failed: ${(e as Error).message}`);
      }
    },
  );
};
