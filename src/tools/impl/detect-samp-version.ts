/**
 * detect-samp-version — auto-detect the running SAMP version (R1/R3/DL).
 */

import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import {
  sendAndWait, stringify, toolTextResponse,
  withClientStamp, resolveClientId, type ToolRegister,
} from "../factory.js";
import { clientContextSchema } from "../schemas.js";

export const register: ToolRegister = (server) => {
  server.tool(
    "detect-samp-version",
    "Auto-detect the running SAMP version (0.3.7 R1 / R3 / DL). Uses memory fingerprinting: reads CPed pool, checks if position offsets look valid. Returns: sampVersion guess, Moonloader version, methods tried. Use this if get-game-info reports '0.3.7 R3' but you're unsure — some custom builds (Arizona) use modified offsets.",
    { ...clientContextSchema.shape },
    async (args) => {
      const clientId = resolveClientId(args.clientId);
      try {
        const result = await sendAndWait<unknown>({
          type: "detect-samp-version",
          clientId,
          timeoutMs: 5_000,
        });
        return toolTextResponse(withClientStamp(stringify(result), clientId));
      } catch (e) {
        return toolTextResponse(`detect-samp-version failed: ${(e as Error).message}`);
      }
    },
  );
};
