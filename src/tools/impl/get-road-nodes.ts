/**
 * get-road-nodes — read GTA:SA path nodes for navigation/routing.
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
    "get-road-nodes",
    "Read GTA:SA path nodes (from paths.dat in memory) within a radius of a position. Each node: id, position (x,y,z), distance, type (0=road, 1=water, 2=air), linkCount. Use this for auto-drive navigation: find next node toward destination, steer toward it. Note: paths.dat isn't always loaded — drive around in-game first to trigger load. Returns empty list with a note if not loaded.",
    {
      x: z.number().optional().describe("Center X. If omitted, returns first N nodes from the pool."),
      y: z.number().optional().describe("Center Y."),
      radius: z.number().min(10).max(2000).default(200).describe("Search radius in meters."),
      limit: z.number().int().min(1).max(500).default(50),
      ...clientContextSchema.shape,
      maxOutputChars: maxOutputCharsSchema,
    },
    async (args) => {
      const clientId = resolveClientId(args.clientId);
      try {
        const result = await sendAndWait<unknown>({
          type: "get-road-nodes",
          data: { x: args.x, y: args.y, radius: args.radius, limit: args.limit },
          clientId,
          timeoutMs: 10_000,
        });
        return toolTextResponse(
          withClientStamp(formatToolText(stringify(result), args.maxOutputChars ?? 6000), clientId),
        );
      } catch (e) {
        return toolTextResponse(`get-road-nodes failed: ${(e as Error).message}`);
      }
    },
  );
};
