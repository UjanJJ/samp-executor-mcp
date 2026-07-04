/**
 * rpc-spy-control — start / stop / clear the RPC packet spy.
 *
 * The spy hooks into SAMP's incoming/outgoing RPC handlers and logs every
 * packet with its id, name (where known), size, and (optionally) decoded
 * payload. Use get-rpc-spy-logs to retrieve captured packets.
 *
 * action: "start" | "stop" | "clear" | "status"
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
    "rpc-spy-control",
    "Control the SAMP RPC packet spy. Action: 'start' (begin logging incoming+outgoing RPC packets), 'stop' (stop logging but keep logs), 'clear' (drop captured logs), 'status' (return current state + counts).",
    {
      action: z.enum(["start", "stop", "clear", "status"]),
      logPayloads: z
        .boolean()
        .default(true)
        .describe("If true, decode and store RPC payloads (uses more memory). Set false for high-RPC servers."),
      ...clientContextSchema?.shape,
    },
    async (args) => {
      const clientId = resolveClientId(args.clientId);
      try {
        const result = await sendAndWait<unknown>({
          type: "rpc-spy-control",
          data: { action: args.action, logPayloads: args.logPayloads },
          clientId,
          timeoutMs: 5_000,
        });
        return toolTextResponse(
          withClientStamp(stringify(result), clientId),
        );
      } catch (e) {
        return toolTextResponse(`rpc-spy-control failed: ${(e as Error).message}`);
      }
    },
  );
};
