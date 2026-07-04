/**
 * search-memory — search GTA:SA / SAMP entity pools by predicate.
 *
 * Supported pool names: 'ped', 'vehicle', 'object', 'pickup', 'building',
 * 'projectile', 'samp-player', 'samp-object', 'samp-vehicle', 'samp-textdraw',
 * 'samp-label', 'samp-marker'.
 *
 * Predicate filters (all optional, combined with AND):
 *   modelId:        exact model id match
 *   modelIn:        array of model ids
 *   healthMin:      ped/vehicle HP >= value
 *   healthMax:      ped/vehicle HP <= value
 *   posNear:        {x, y, z, radius} — within radius of point
 *   maxDistance:    within radius of local player (mutually exclusive with posNear)
 *   skinId:         ped skin id (SAMP)
 *   hasDriver:      (vehicles) true = only vehicles with a driver
 *
 * Returns: array of {poolSlot, handle, modelId, position, health, ...}
 */

import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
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

const POOL_NAMES = [
  "ped",
  "vehicle",
  "object",
  "pickup",
  "building",
  "projectile",
  "samp-player",
  "samp-object",
  "samp-vehicle",
  "samp-textdraw",
  "samp-label",
  "samp-marker",
] as const;

export const register: ToolRegister = (server) => {
  server.tool(
    "search-memory",
    `Search a GTA:SA / SAMP entity pool by predicate. Supported pools: ${POOL_NAMES.join(", ")}. Returns matching entities as {poolSlot, handle, modelId, position, health, ...}. Use summaryOnly=true for just a count + first few matches. This is the SAMP equivalent of roblox-mcp's search-instances — but predicate-based, not CSS-selector-based.`,
    {
      pool: z.enum(POOL_NAMES).describe("Which entity pool to search."),
      modelId: z.number().int().optional(),
      modelIn: z.array(z.number().int()).optional(),
      healthMin: z.number().optional(),
      healthMax: z.number().optional(),
      posNear: z
        .object({
          x: z.number(),
          y: z.number(),
          z: z.number(),
          radius: z.number().min(0),
        })
        .optional(),
      maxDistance: z.number().min(0).optional(),
      skinId: z.number().int().optional(),
      hasDriver: z.boolean().optional(),
      limit: z.number().int().min(1).max(500).default(50).optional(),
      ...clientContextSchema?.shape,
      maxOutputChars: maxOutputCharsSchema,
      summaryOnly: summaryOnlySchema,
    },
    async (args) => {
      const clientId = resolveClientId(args.clientId);
      try {
        const result = await sendAndWait<unknown>({
          type: "search-memory",
          data: {
            pool: args.pool,
            modelId: args.modelId,
            modelIn: args.modelIn,
            healthMin: args.healthMin,
            healthMax: args.healthMax,
            posNear: args.posNear,
            maxDistance: args.maxDistance,
            skinId: args.skinId,
            hasDriver: args.hasDriver,
            limit: args.limit,
            summaryOnly: args.summaryOnly,
          },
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
        return toolTextResponse(`search-memory failed: ${(e as Error).message}`);
      }
    },
  );
};
