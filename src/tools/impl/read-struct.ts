/**
 * read-struct — read fields from a GTA:SA / SAMP struct at a known address
 * or from a pool slot.
 *
 * Either:
 *   - address + struct (one of the predefined layouts), OR
 *   - pool + slot (resolves the address from the pool), OR
 *   - address + fields (explicit list of {name, offset, type})
 *
 * Field types: u8, s8, u16, s16, u32, s32, f32, f64, char[N], ptr.
 *
 * Predefined structs (SAMP 0.3.7 R3):
 *   CPed, CVehicle, CObject, CPickup, SAMPPlayer, SAMPRemotePlayer,
 *   SAMPTextDraw, SAMPObject, SAMPVehicle, SAMPPool, CPool, CEntity.
 */

import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import {
  sendAndWait,
  stringify,
  toolTextResponse,
  withClientStamp,
  resolveClientId,
  type ToolRegister,
} from "../factory.js";
import { clientContextSchema, maxOutputCharsSchema } from "../schemas.js";

const FIELD_TYPES = [
  "u8",
  "s8",
  "u16",
  "s16",
  "u32",
  "s32",
  "f32",
  "f64",
  "char8",
  "char16",
  "char32",
  "char64",
  "char128",
  "char256",
  "ptr",
] as const;

const PREDEFINED = [
  "CPed",
  "CVehicle",
  "CObject",
  "CPickup",
  "SAMPPlayer",
  "SAMPRemotePlayer",
  "SAMPTextDraw",
  "SAMPObject",
  "SAMPVehicle",
  "SAMPPool",
  "CPool",
  "CEntity",
] as const;

export const register: ToolRegister = (server) => {
  server.tool(
    "read-struct",
    `Read fields from a GTA:SA / SAMP struct. Provide EITHER (a) address + struct (one of ${PREDEFINED.join(", ")}), OR (b) pool + slot (resolves address from a pool — pool names: ped, vehicle, object, pickup, samp-player, samp-object, samp-vehicle), OR (c) address + fields (explicit list of {name, offset, type}). Field types: ${FIELD_TYPES.join(", ")}. Returns {fieldName: value, ...}.`,
    {
      address: z
        .string()
        .optional()
        .describe("Hex or decimal address. e.g. '0xB7CD98' or '12091032'."),
      struct: z.enum(PREDEFINED).optional(),
      pool: z
        .enum([
          "ped",
          "vehicle",
          "object",
          "pickup",
          "samp-player",
          "samp-object",
          "samp-vehicle",
        ])
        .optional(),
      slot: z.number().int().min(0).optional(),
      fields: z
        .array(
          z.object({
            name: z.string(),
            offset: z.number().int().min(0),
            type: z.enum(FIELD_TYPES),
          }),
        )
        .optional()
        .describe("Explicit field list. Use this if you don't want a predefined struct."),
      maxDepth: z
        .number()
        .int()
        .min(0)
        .max(3)
        .default(1)
        .optional()
        .describe("If >0, follow ptr fields one or more levels deep."),
      ...clientContextSchema?.shape,
      maxOutputChars: maxOutputCharsSchema,
    },
    async (args) => {
      const clientId = resolveClientId(args.clientId);
      if (!args.address && !args.pool) {
        return toolTextResponse(
          "read-struct: provide either `address` or `pool`+`slot`.",
        );
      }
      try {
        const result = await sendAndWait<unknown>({
          type: "read-struct",
          data: {
            address: args.address,
            struct: args.struct,
            pool: args.pool,
            slot: args.slot,
            fields: args.fields,
            maxDepth: args.maxDepth,
          },
          clientId,
          timeoutMs: 5_000,
        });
        return toolTextResponse(
          withClientStamp(stringify(result), clientId),
        );
      } catch (e) {
        return toolTextResponse(`read-struct failed: ${(e as Error).message}`);
      }
    },
  );
};
