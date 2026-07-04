/**
 * raycast — check if a line between two points is clear of obstacles.
 * Uses GTA:SA's isLineOfSightClear (ProcessLineOfSight). Critical for
 * auto-drive collision avoidance, aim/wallbang checks, visibility tests.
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
    "raycast",
    "Check if the line between two 3D points is clear of obstacles. Uses GTA:SA's isLineOfSightClear (ProcessLineOfSight under the hood). Returns {hit: bool, distance: number}. hit=true means an obstacle blocks the line. Specify which surfaces to check via checkBuildings/checkVehicles/checkPeds/checkObjects/checkWater (all default true except water). Critical for: auto-drive (look-ahead collision), aim checks (wallbang detection), visibility tests (can I see this player?).",
    {
      from: z.object({ x: z.number(), y: z.number(), z: z.number() }),
      to: z.object({ x: z.number(), y: z.number(), z: z.number() }),
      checkBuildings: z.boolean().default(true),
      checkVehicles: z.boolean().default(true),
      checkPeds: z.boolean().default(true),
      checkObjects: z.boolean().default(true),
      checkWater: z.boolean().default(false),
      ...clientContextSchema.shape,
    },
    async (args) => {
      const clientId = resolveClientId(args.clientId);
      try {
        const result = await sendAndWait<unknown>({
          type: "raycast",
          data: {
            from: args.from, to: args.to,
            checkBuildings: args.checkBuildings,
            checkVehicles: args.checkVehicles,
            checkPeds: args.checkPeds,
            checkObjects: args.checkObjects,
            checkWater: args.checkWater,
          },
          clientId,
          timeoutMs: 3_000,
        });
        return toolTextResponse(withClientStamp(stringify(result), clientId));
      } catch (e) {
        return toolTextResponse(`raycast failed: ${(e as Error).message}`);
      }
    },
  );
};
