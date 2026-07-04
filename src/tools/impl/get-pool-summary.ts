/**
 * get-pool-summary — counts of GTA:SA entity pools (peds, vehicles, objects,
 * buildings, pickups, etc.) plus SAMP-specific pools (streamed players, text-
 * draws, 3D labels, markers, objects).
 *
 * Cheap call — use this BEFORE detailed memory inspection.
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
    "get-pool-summary",
    "Get summary counts of all GTA:SA + SAMP entity pools: peds, vehicles, objects, buildings, pickups, projectiles, plus SAMP streamed players, textdraws, 3D text labels, markers, and SAMP objects. Cheap call — use this BEFORE detailed memory inspection to know what's in the world.",
    { ...clientContextSchema?.shape },
    async (args) => {
      const clientId = resolveClientId(args.clientId);
      try {
        const result = await sendAndWait<unknown>({
          type: "get-pool-summary",
          clientId,
          timeoutMs: 5_000,
        });
        return toolTextResponse(withClientStamp(stringify(result), clientId));
      } catch (e) {
        return toolTextResponse(`get-pool-summary failed: ${(e as Error).message}`);
      }
    },
  );
};
