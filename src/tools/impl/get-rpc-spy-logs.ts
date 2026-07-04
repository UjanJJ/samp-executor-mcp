/**
 * get-rpc-spy-logs — retrieve captured RPC packets.
 *
 * Filters:
 *   direction: 'in' | 'out' | 'both'
 *   rpcId:     only packets with this RPC id
 *   rpcName:   only packets with this name (case-sensitive substring)
 *   sinceId:   only logs with internal id > sinceId (for incremental polling)
 *   limit:     max logs to return (default 100)
 *   summaryOnly: return just counts per (direction, rpcId, rpcName)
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

export const register: ToolRegister = (server) => {
  server.tool(
    "get-rpc-spy-logs",
    "Retrieve captured SAMP RPC packets from the spy. Filters: direction (in/out/both), rpcId, rpcName (substring), sinceId (incremental polling), limit. Each log entry: {logId, direction, rpcId, rpcName, size, payload (decoded if available), timestamp}. Use summaryOnly=true for just counts per RPC.",
    {
      direction: z.enum(["in", "out", "both"]).default("both"),
      rpcId: z.number().int().min(0).max(255).optional(),
      rpcName: z.string().optional(),
      sinceId: z.number().int().min(0).default(0).optional(),
      limit: z.number().int().min(1).max(1000).default(100),
      ...clientContextSchema?.shape,
      maxOutputChars: maxOutputCharsSchema,
      summaryOnly: summaryOnlySchema,
    },
    async (args) => {
      const clientId = resolveClientId(args.clientId);
      try {
        const result = await sendAndWait<unknown>({
          type: "get-rpc-spy-logs",
          data: {
            direction: args.direction,
            rpcId: args.rpcId,
            rpcName: args.rpcName,
            sinceId: args.sinceId,
            limit: args.limit,
            summaryOnly: args.summaryOnly,
          },
          clientId,
          timeoutMs: 5_000,
        });
        const text = stringify(result);
        return toolTextResponse(
          withClientStamp(
            formatToolText(text, args.maxOutputChars ?? 6000),
            clientId,
          ),
        );
      } catch (e) {
        return toolTextResponse(`get-rpc-spy-logs failed: ${(e as Error).message}`);
      }
    },
  );
};
