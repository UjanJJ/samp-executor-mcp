/**
 * get-nearby-entities — fast spatial query for entities around the local player.
 * Returns peds/vehicles/objects/pickups/SAMP-players within a radius, each
 * with position, velocity, speed, heading, distance. Critical for auto-drive,
 * ESP, and any spatial reasoning.
 */

import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import {
  sendAndWait, formatToolText, stringify, toolTextResponse,
  withClientStamp, resolveClientId, type ToolRegister,
} from "../factory.js";
import { clientContextSchema, maxOutputCharsSchema, summaryOnlySchema } from "../schemas.js";

const ENTITY_TYPES = ["ped", "vehicle", "object", "pickup", "samp-player"] as const;

export const register: ToolRegister = (server) => {
  server.tool(
    "get-nearby-entities",
    "Fast spatial query: returns all entities within `radius` meters of the local player, each with position, velocity, speed, heading, health, distance. Specify which pools via `types` (default: ped, vehicle, samp-player). Use summaryOnly=true for a compact count-only view. THIS IS THE WORKHORSE for any script that needs to understand the world: auto-drive scans for vehicles/peds in front, ESP lists nearby players, anti-collision checks for obstacles.",
    {
      radius: z.number().min(1).max(2000).default(60),
      types: z.array(z.enum(ENTITY_TYPES)).default(["ped", "vehicle", "samp-player"]),
      limit: z.number().int().min(1).max(500).default(100),
      ...clientContextSchema.shape,
      maxOutputChars: maxOutputCharsSchema,
      summaryOnly: summaryOnlySchema,
    },
    async (args) => {
      const clientId = resolveClientId(args.clientId);
      try {
        const result = await sendAndWait<unknown>({
          type: "get-nearby-entities",
          data: { radius: args.radius, types: args.types, limit: args.limit, summaryOnly: args.summaryOnly },
          clientId,
          timeoutMs: 10_000,
        });
        return toolTextResponse(
          withClientStamp(formatToolText(stringify(result), args.maxOutputChars ?? 6000), clientId),
        );
      } catch (e) {
        return toolTextResponse(`get-nearby-entities failed: ${(e as Error).message}`);
      }
    },
  );
};
