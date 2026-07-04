/**
 * memory-snapshot — capture & diff snapshots of game memory state.
 *
 * Actions:
 *   snapshot  — capture current state of pools (named)
 *   list      — list all stored snapshots
 *   get       — fetch one snapshot by name
 *   delete    — remove a snapshot
 *   diff      — compare two snapshots (added/removed/modified entities)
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
    "memory-snapshot",
    "Capture and diff snapshots of game memory state. Actions: 'snapshot' (capture current peds/vehicles/samp-players with positions+HP, give it a name), 'list' (all stored snapshots), 'get' (fetch one by name), 'diff' (compare two snapshots — returns added/removed/modified entities), 'delete'. Use this to answer 'what changed between two points in time?' — e.g. snapshot before opening a dialog, then diff after to see what server RPCs modified in memory.",
    {
      action: z.enum(["snapshot", "list", "get", "delete", "diff"]).describe("Action to perform."),
      name: z.string().optional().describe("Snapshot name. Required for get/delete, used as label for snapshot/diff."),
      from: z.string().optional().describe("Snapshot name to diff from (action='diff')."),
      to: z.string().optional().describe("Snapshot name to diff to (action='diff')."),
      pools: z.array(z.enum(["ped", "vehicle", "object", "pickup", "samp-player"])).default(["ped", "vehicle", "samp-player"]).optional(),
      ...clientContextSchema.shape,
      maxOutputChars: maxOutputCharsSchema,
    },
    async (args) => {
      const clientId = resolveClientId(args.clientId);
      try {
        const result = await sendAndWait<unknown>({
          type: "memory-snapshot",
          data: {
            action: args.action,
            name: args.name,
            from: args.from,
            to: args.to,
            pools: args.pools,
          },
          clientId,
          timeoutMs: 15_000,
        });
        return toolTextResponse(
          withClientStamp(formatToolText(stringify(result), args.maxOutputChars ?? 6000), clientId),
        );
      } catch (e) {
        return toolTextResponse(`memory-snapshot failed: ${(e as Error).message}`);
      }
    },
  );
};
