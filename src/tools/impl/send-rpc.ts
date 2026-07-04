/**
 * send-rpc — send an arbitrary SAMP RPC packet to the server.
 *
 * Either:
 *   - rpcId + rawBytes (hex string), OR
 *   - rpcName (resolved via the known-RPC table) + optional args
 *
 * ⚠️ WARNING: sending arbitrary RPCs can get you banned. Always observe with
 * the RPC spy first to understand expected payload formats.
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

export const register: ToolRegister = (server) => {
  server.tool(
    "send-rpc",
    "Send an arbitrary SAMP RPC packet to the server. Provide EITHER rpcId (0-254) + rawBytes (hex string like '0A0B1F'), OR rpcName (looked up in the known RPC table — see RPC_LIST) + optional args (JSON-encoded bs-packed values). WARNING: sending arbitrary RPCs can trigger anti-cheat. Use rpc-spy-control + get-rpc-spy-logs first to understand expected payload formats.",
    {
      rpcId: z.number().int().min(0).max(254).optional(),
      rpcName: z
        .string()
        .optional()
        .describe("RPC name from the known list (e.g. 'ScmEvent', 'ServerJoin', 'Chat')."),
      rawBytes: z
        .string()
        .optional()
        .describe("Hex-encoded payload bytes (without RPC id/length prefix — connector adds those)."),
      args: z
        .array(z.unknown())
        .optional()
        .describe("Alternative to rawBytes: a list of values to bs-write (number|string|bool). Connector infers types."),
      ...clientContextSchema?.shape,
    },
    async (args) => {
      const clientId = resolveClientId(args.clientId);
      if (args.rpcId === undefined && !args.rpcName) {
        return toolTextResponse(
          "send-rpc: provide either `rpcId` or `rpcName`.",
        );
      }
      try {
        const result = await sendAndWait<unknown>({
          type: "send-rpc",
          data: {
            rpcId: args.rpcId,
            rpcName: args.rpcName,
            rawBytes: args.rawBytes,
            args: args.args,
          },
          clientId,
          timeoutMs: 5_000,
        });
        return toolTextResponse(
          withClientStamp(stringify(result), clientId),
        );
      } catch (e) {
        return toolTextResponse(`send-rpc failed: ${(e as Error).message}`);
      }
    },
  );
};
