/**
 * write-struct — write fields into a GTA:SA / SAMP struct.
 *
 * Same addressing modes as read-struct (address / pool+slot).
 * `writes` is an array of {offset, type, value}.
 *
 * ⚠️ WARNING: writing to memory can crash the game, get you banned by
 * anti-cheat, or corrupt saves. Use read-struct first to verify addresses.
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
import { clientContextSchema } from "../schemas.js";

const FIELD_TYPES = [
  "u8",
  "s8",
  "u16",
  "s16",
  "u32",
  "s32",
  "f32",
  "f64",
  "ptr",
] as const;

export const register: ToolRegister = (server) => {
  server.tool(
    "write-struct",
    "Write fields into a GTA:SA / SAMP struct at a known address or pool slot. WARNING: writing to memory can crash the game, trigger anti-cheat bans, or corrupt saves. ALWAYS use read-struct first to verify addresses and field offsets. Each write is {offset, type, value}; types: u8, s8, u16, s16, u32, s32, f32, f64, ptr.",
    {
      address: z.string().optional(),
      pool: z
        .enum(["ped", "vehicle", "object", "samp-player", "samp-object", "samp-vehicle"])
        .optional(),
      slot: z.number().int().min(0).optional(),
      writes: z
        .array(
          z.object({
            offset: z.number().int().min(0),
            type: z.enum(FIELD_TYPES),
            value: z.union([z.number(), z.string()]),
          }),
        )
        .min(1)
        .max(64),
      verify: z
        .boolean()
        .default(true)
        .describe("If true, re-reads the fields after writing and returns the new values."),
      ...clientContextSchema?.shape,
    },
    async (args) => {
      const clientId = resolveClientId(args.clientId);
      if (!args.address && !args.pool) {
        return toolTextResponse(
          "write-struct: provide either `address` or `pool`+`slot`.",
        );
      }
      try {
        const result = await sendAndWait<unknown>({
          type: "write-struct",
          data: {
            address: args.address,
            pool: args.pool,
            slot: args.slot,
            writes: args.writes,
            verify: args.verify,
          },
          clientId,
          timeoutMs: 5_000,
        });
        return toolTextResponse(
          withClientStamp(stringify(result), clientId),
        );
      } catch (e) {
        return toolTextResponse(`write-struct failed: ${(e as Error).message}`);
      }
    },
  );
};
