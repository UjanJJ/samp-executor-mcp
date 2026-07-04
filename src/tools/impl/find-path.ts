/**
 * find-path — find a route between two points via road nodes.
 * Currently greedy nearest-neighbor; full A* over link graph would be slower in Lua.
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
    "find-path",
    "Find a route between two 3D points via GTA:SA road nodes. Returns: start node (nearest to `from`), end node (nearest to `to`), total distance, initial heading. Currently uses greedy nearest-node matching (not full A*) — gives you the next waypoint to steer toward. For full pathfinding, walk the link graph in Lua (each node has 4 link slots at +0x10). Use this for auto-drive: get start+end, compute heading, steer toward end node.",
    {
      from: z.object({ x: z.number(), y: z.number(), z: z.number() }),
      to: z.object({ x: z.number(), y: z.number(), z: z.number() }),
      ...clientContextSchema.shape,
    },
    async (args) => {
      const clientId = resolveClientId(args.clientId);
      try {
        const result = await sendAndWait<unknown>({
          type: "find-path",
          data: { from: args.from, to: args.to },
          clientId,
          timeoutMs: 10_000,
        });
        return toolTextResponse(withClientStamp(stringify(result), clientId));
      } catch (e) {
        return toolTextResponse(`find-path failed: ${(e as Error).message}`);
      }
    },
  );
};
