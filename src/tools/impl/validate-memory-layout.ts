/**
 * validate-memory-layout — verify SAMP 0.3.7 R3 offsets match the running build.
 */

import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import {
  sendAndWait, stringify, toolTextResponse,
  withClientStamp, resolveClientId, type ToolRegister,
} from "../factory.js";
import { clientContextSchema } from "../schemas.js";

export const register: ToolRegister = (server) => {
  server.tool(
    "validate-memory-layout",
    "Verify the SAMP 0.3.7 R3 memory offsets match the running SAMP build. Reads each pool base pointer, checks it's non-null, reads the local player ped, verifies the position is within GTA SA map bounds. Returns: per-pool validity, SAMP version guess, warnings. Call this FIRST if you're on a custom SAMP build (Arizona, SRV, Phoenix) — if offsetsValid is false, write-struct will likely crash the game.",
    { ...clientContextSchema.shape },
    async (args) => {
      const clientId = resolveClientId(args.clientId);
      try {
        const result = await sendAndWait<unknown>({
          type: "validate-memory-layout",
          clientId,
          timeoutMs: 5_000,
        });
        return toolTextResponse(withClientStamp(stringify(result), clientId));
      } catch (e) {
        return toolTextResponse(`validate-memory-layout failed: ${(e as Error).message}`);
      }
    },
  );
};
