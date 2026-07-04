/**
 * get-local-player — full state of the local player.
 * Includes position, rotation, HP, armor, money, skin, weapons, current
 * vehicle (if any), wanted level, interior, virtual world, and SAMP-specific
 * state (admin level, score, ping, nickname).
 */

import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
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
    "get-local-player",
    "Get the full state of the local (controlled) player: position (x,y,z), rotation, HP, armor, money, skin id, weapons (with ammo), current vehicle (id + model, if any), wanted level, interior, virtual world, plus SAMP-side state (nickname, score, ping, admin level if known).",
    { ...clientContextSchema?.shape },
    async (args) => {
      const clientId = resolveClientId(args.clientId);
      try {
        const result = await sendAndWait<unknown>({
          type: "get-local-player",
          clientId,
          timeoutMs: 5_000,
        });
        return toolTextResponse(withClientStamp(stringify(result), clientId));
      } catch (e) {
        return toolTextResponse(`get-local-player failed: ${(e as Error).message}`);
      }
    },
  );
};
