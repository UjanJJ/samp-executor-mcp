/**
 * get-vehicle-details — full state of a specific vehicle.
 * Resolves by vehiclePtr, vehicleSlot, or currentVehicle=true (the one the
 * local player is driving). Returns position, velocity, speed (m/s, km/h, mph),
 * heading, quaternion, modelId, health, colors, engine/lights/siren state,
 * driver/passenger ped pointers.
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
    "get-vehicle-details",
    "Get the full state of a vehicle: position, velocity vector, speed (in m/s, km/h, mph), heading (radians), quaternion, modelId, health, primaryColor, secondaryColor, engineOn, lightsOn, sirenOn, driverPtr, passengerPtr. Resolve the vehicle via: vehiclePtr (from search-memory), vehicleSlot (pool index), or currentVehicle=true (the one the local player is driving). Use this after get-nearby-entities to inspect a specific vehicle of interest.",
    {
      vehiclePtr: z.string().optional().describe("Hex/decimal address. e.g. '0x12345678' or '305419896'."),
      vehicleSlot: z.number().int().min(0).max(109).optional().describe("CVehicle pool slot index."),
      currentVehicle: z.boolean().optional().describe("If true, returns the vehicle the local player is currently driving."),
      ...clientContextSchema.shape,
    },
    async (args) => {
      const clientId = resolveClientId(args.clientId);
      try {
        const result = await sendAndWait<unknown>({
          type: "get-vehicle-details",
          data: {
            vehiclePtr: args.vehiclePtr,
            vehicleSlot: args.vehicleSlot,
            currentVehicle: args.currentVehicle,
          },
          clientId,
          timeoutMs: 5_000,
        });
        return toolTextResponse(withClientStamp(stringify(result), clientId));
      } catch (e) {
        return toolTextResponse(`get-vehicle-details failed: ${(e as Error).message}`);
      }
    },
  );
};
